import { Injectable, OnDestroy } from '@angular/core';
import { HttpClient, HttpEventType, HttpResponse } from '@angular/common/http';
import { environment } from 'environments/environment';
import { getHttpOptions } from '@services/apicore/api.service';
import { SdcMiapBridgeService } from './sdc-miap-bridge.service';
import { ChatAttachmentInfo, MiapFileRefPayload } from '../models/miap-chatroom.models';

export interface BucketUploadResult {
    attachment: ChatAttachmentInfo;
    miapRef?: MiapFileRefPayload;
}

@Injectable({ providedIn: 'root' })
export class EncryptedFilebucketService implements OnDestroy {
    private readonly ephemeralObjectUrls = new Set<string>();

    constructor(
        private http: HttpClient,
        private sdcBridge: SdcMiapBridgeService
    ) {}

    ngOnDestroy(): void {
        this.revokeAllEphemeralUrls();
    }

    revokeAllEphemeralUrls(): void {
        for (const url of this.ephemeralObjectUrls) {
            try {
                URL.revokeObjectURL(url);
            } catch {}
        }
        this.ephemeralObjectUrls.clear();
    }

    createEphemeralUrl(bytes: Uint8Array, mimeType: string): string {
        const blob = new Blob([this.asArrayBuffer(bytes)], { type: mimeType || 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        this.ephemeralObjectUrls.add(url);
        return url;
    }

    /**
     * Subida estándar por FileBuckets para mensajes naturales (sin modo privado MIAP).
     */
    async uploadNaturalAttachment(
        file: File,
        bucketId: string,
        onProgress?: (pct: number) => void
    ): Promise<BucketUploadResult> {
        const safeBucket = this.sanitizeBucketId(bucketId || 'chatroom-natural');
        const form = new FormData();
        form.append('identificador', safeBucket);
        form.append('archivos', file, file.name);

        const body = await this.uploadFormDataWithProgress(safeBucket, form, onProgress);
        const item = this.extractFirstBucketItem(body, file.name);
        const ext = (file.name.split('.').pop() || 'FILE').toUpperCase();

        return {
            attachment: {
                bucketId: safeBucket,
                objectName: item.nombre || file.name,
                origName: file.name,
                origMime: file.type || 'application/octet-stream',
                sizeBytes: file.size,
                sizeLabel: this.formatBytes(file.size),
                extension: ext,
                icon: this.resolveIcon(ext),
                isEncryptedMiap: false
            }
        };
    }

    /**
     * Cifra el archivo en cliente (Rust SDC o WebCrypto AES-256-GCM) ANTES de subirlo a FileBuckets.
     * FileBuckets solo recibe un objeto opaco <uuid>.miap.enc sin nombre ni MIME real.
     */
    async encryptAndUploadMiapAttachment(
        file: File,
        sessionId: string,
        onProgress?: (pct: number) => void
    ): Promise<BucketUploadResult> {
        const origMime = file.type || 'application/octet-stream';
        const plainBuffer = await file.arrayBuffer();
        const safeBucket = this.sanitizeBucketId(`miap-${sessionId.slice(0, 12)}`);

        let cipherBytes: Uint8Array;
        let meta: {
            object_name: string;
            size_plain: number;
            size_cipher: number;
            sha256_plain: string;
            sha256_cipher: string;
            dek_b64: string;
            nonce_b64: string;
        };

        const useSdc = await this.sdcBridge.ensureConnected();
        if (useSdc) {
            const copyBuf = plainBuffer.slice(0);
            new Uint8Array(plainBuffer).fill(0);
            const res = await this.sdcBridge.invoke<{ cipherBuffer: ArrayBuffer; meta: any }>(
                'MIAP_ENCRYPT_BUCKET',
                { bytes: copyBuf, origMime },
                [copyBuf]
            );
            cipherBytes = new Uint8Array(res.cipherBuffer);
            meta = res.meta;
        } else {
            const plainArr = new Uint8Array(plainBuffer);
            const encrypted = await this.encryptInWebCrypto(plainArr, origMime);
            plainArr.fill(0);
            cipherBytes = encrypted.cipherBytes;
            meta = encrypted.meta;
        }

        const opaqueBlob = new Blob([this.asArrayBuffer(cipherBytes)], { type: 'application/octet-stream' });
        const form = new FormData();
        form.append('identificador', safeBucket);
        form.append('archivos', opaqueBlob, meta.object_name);

        const respBody = await this.uploadFormDataWithProgress(safeBucket, form, onProgress, true);
        const item = this.extractFirstBucketItem(respBody, meta.object_name);
        const storedObjectName = item.nombre || meta.object_name;
        const ext = (file.name.split('.').pop() || 'ENC').toUpperCase();

        const miapRef: MiapFileRefPayload = {
            v: 1,
            kind: 'file_ref',
            bucket_id: safeBucket,
            object_name: storedObjectName,
            ruta: item.ruta || undefined,
            trx: respBody?.transaccion || item.transaccion || undefined,
            orig_name: file.name,
            orig_mime: origMime,
            size_plain: meta.size_plain,
            size_cipher: meta.size_cipher,
            sha256_plain: meta.sha256_plain,
            sha256_cipher: meta.sha256_cipher,
            dek_b64: meta.dek_b64,
            nonce_b64: meta.nonce_b64,
            cipher: 'AES-256-GCM',
            sent_at: Date.now()
        };

        return {
            miapRef,
            attachment: {
                bucketId: safeBucket,
                objectName: storedObjectName,
                origName: file.name,
                origMime,
                sizeBytes: file.size,
                sizeLabel: this.formatBytes(file.size),
                extension: ext,
                icon: this.resolveIcon(ext),
                isEncryptedMiap: true,
                miapRef
            }
        };
    }

    async downloadNaturalBlobUrl(bucketId: string, objectName: string, mimeType: string): Promise<string> {
        const bytes = await this.fetchBucketDocument(bucketId, objectName);
        return this.createEphemeralUrl(bytes, mimeType);
    }

    async downloadAndDecryptMiapFile(ref: MiapFileRefPayload): Promise<{ plainBytes: Uint8Array; objectUrl: string }> {
        const cipherBytes = await this.fetchMiapBucketDocument(ref.bucket_id, ref.object_name);

        let plainBytes: Uint8Array;
        const useSdc = await this.sdcBridge.ensureConnected();
        if (useSdc) {
            const buf = cipherBytes.buffer.slice(cipherBytes.byteOffset, cipherBytes.byteOffset + cipherBytes.byteLength);
            const res = await this.sdcBridge.invoke<{ plainBuffer: ArrayBuffer }>(
                'MIAP_DECRYPT_BUCKET',
                {
                    cipherBuffer: buf,
                    dekB64: ref.dek_b64,
                    nonceB64: ref.nonce_b64,
                    sha256Plain: ref.sha256_plain,
                    sha256Cipher: ref.sha256_cipher,
                    origMime: ref.orig_mime
                },
                [buf]
            );
            plainBytes = new Uint8Array(res.plainBuffer);
        } else {
            plainBytes = await this.decryptInWebCrypto(cipherBytes, ref);
        }

        const objectUrl = this.createEphemeralUrl(plainBytes, ref.orig_mime);
        return { plainBytes, objectUrl };
    }

    private fetchMiapBucketDocument(bucketId: string, objectName: string): Promise<Uint8Array> {
        const url = `${environment.API}miap/dwscdn/${encodeURIComponent(bucketId)}/${encodeURIComponent(objectName)}`;
        const opts = {
            ...getHttpOptions(false),
            responseType: 'arraybuffer' as 'json'
        };
        return new Promise<Uint8Array>((resolve, reject) => {
            this.http.get<ArrayBuffer>(url, opts).subscribe({
                next: (buf) => resolve(new Uint8Array(buf)),
                error: (err) => reject(new Error(err?.error?.error || err?.error?.message || `Error HTTP ${err?.status || ''} descargando objeto MIAP`))
            });
        });
    }

    private fetchBucketDocument(bucketId: string, objectName: string): Promise<Uint8Array> {
        const url = `${environment.API}getdocument/${encodeURIComponent(bucketId)}/${encodeURIComponent(objectName)}`;
        const opts = {
            ...getHttpOptions(false),
            responseType: 'arraybuffer' as 'json'
        };
        return new Promise<Uint8Array>((resolve, reject) => {
            this.http.get<ArrayBuffer>(url, opts).subscribe({
                next: (buf) => resolve(new Uint8Array(buf)),
                error: (err) => reject(new Error(err?.error?.message || `Error HTTP ${err?.status || ''} descargando objeto de FileBucket`))
            });
        });
    }

    private uploadFormDataWithProgress(
        bucketId: string,
        form: FormData,
        onProgress?: (pct: number) => void,
        miapMode = false
    ): Promise<any> {
        const endpoint = miapMode ? 'miap/filebuckets' : 'filebuckets';
        const url = `${environment.API}${endpoint}/${encodeURIComponent(bucketId)}`;
        const opts = {
            ...getHttpOptions(false),
            reportProgress: true,
            observe: 'events' as const
        };
        return new Promise<any>((resolve, reject) => {
            this.http.post(url, form, opts).subscribe({
                next: (ev) => {
                    if (ev.type === HttpEventType.UploadProgress && ev.total) {
                        const pct = Math.min(99, Math.round((100 * ev.loaded) / ev.total));
                        onProgress?.(pct);
                    } else if (ev.type === HttpEventType.Response) {
                        onProgress?.(100);
                        resolve((ev as HttpResponse<any>).body);
                    }
                },
                error: (err) => {
                    const status = err?.status;
                    if (status === 403) {
                        reject(new Error('Autorización denegada (403) al subir archivo a FileBucket.'));
                    } else {
                        reject(new Error(err?.error?.msj || err?.error?.error || 'Error subiendo archivo a FileBucket.'));
                    }
                }
            });
        });
    }

    private extractFirstBucketItem(resp: any, fallbackName: string): any {
        if (!resp) return { nombre: fallbackName };
        if (Array.isArray(resp.archivos) && resp.archivos.length > 0) return resp.archivos[0];
        if (Array.isArray(resp.items) && resp.items.length > 0) return resp.items[0]?.item || resp.items[0];
        if (Array.isArray(resp.Cuerpo) && resp.Cuerpo.length > 0) return resp.Cuerpo[0];
        return { nombre: resp.nombre || fallbackName, ruta: resp.ruta, transaccion: resp.transaccion };
    }

    private async encryptInWebCrypto(plain: Uint8Array, origMime: string) {
        const dek = new Uint8Array(32);
        const nonce = new Uint8Array(12);
        crypto.getRandomValues(dek);
        crypto.getRandomValues(nonce);

        const sha256Plain = await this.sha256Hex(plain);
        const aad = new TextEncoder().encode(`MIAP-FB-v1:${sha256Plain}:${origMime.trim()}`);
        const key = await crypto.subtle.importKey('raw', this.asArrayBuffer(dek), { name: 'AES-GCM' }, false, ['encrypt']);
        const cipherBuf = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv: this.asArrayBuffer(nonce), additionalData: this.asArrayBuffer(aad), tagLength: 128 },
            key,
            this.asArrayBuffer(plain)
        );
        const cipherBytes = new Uint8Array(cipherBuf);
        const sha256Cipher = await this.sha256Hex(cipherBytes);
        const dekB64 = this.toBase64(dek);
        const nonceB64 = this.toBase64(nonce);
        dek.fill(0);

        const objectName = `${this.randomUuidV4()}.miap.enc`;
        return {
            cipherBytes,
            meta: {
                object_name: objectName,
                size_plain: plain.byteLength,
                size_cipher: cipherBytes.byteLength,
                sha256_plain: sha256Plain,
                sha256_cipher: sha256Cipher,
                dek_b64: dekB64,
                nonce_b64: nonceB64
            }
        };
    }

    private async decryptInWebCrypto(cipherBytes: Uint8Array, ref: MiapFileRefPayload): Promise<Uint8Array> {
        if (ref.sha256_cipher) {
            const actualCipherHash = await this.sha256Hex(cipherBytes);
            if (actualCipherHash.toLowerCase() !== ref.sha256_cipher.trim().toLowerCase()) {
                throw new Error('Fallo de integridad: el hash SHA-256 del objeto cifrado en FileBucket no coincide.');
            }
        }
        const dek = this.fromBase64(ref.dek_b64);
        const nonce = this.fromBase64(ref.nonce_b64);
        if (dek.byteLength !== 32 || nonce.byteLength !== 12) {
            dek.fill(0);
            throw new Error('Parámetros criptográficos del adjunto MIAP inválidos.');
        }

        const aad = new TextEncoder().encode(
            `MIAP-FB-v1:${ref.sha256_plain.trim().toLowerCase()}:${ref.orig_mime.trim()}`
        );
        const key = await crypto.subtle.importKey('raw', this.asArrayBuffer(dek), { name: 'AES-GCM' }, false, ['decrypt']);
        dek.fill(0);

        let plainBuf: ArrayBuffer;
        try {
            plainBuf = await crypto.subtle.decrypt(
                { name: 'AES-GCM', iv: this.asArrayBuffer(nonce), additionalData: this.asArrayBuffer(aad), tagLength: 128 },
                key,
                this.asArrayBuffer(cipherBytes)
            );
        } catch {
            throw new Error('Fallo de autenticidad AES-256-GCM al abrir adjunto de FileBucket.');
        }
        const plain = new Uint8Array(plainBuf);
        const actualPlainHash = await this.sha256Hex(plain);
        if (actualPlainHash.toLowerCase() !== ref.sha256_plain.trim().toLowerCase()) {
            plain.fill(0);
            throw new Error('Fallo de integridad post-descifrado en archivo FileBucket.');
        }
        return plain;
    }

    private asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
        return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    }

    private async sha256Hex(data: Uint8Array): Promise<string> {
        const digest = await crypto.subtle.digest('SHA-256', this.asArrayBuffer(data));
        return Array.from(new Uint8Array(digest))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
    }

    private toBase64(bytes: Uint8Array): string {
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return btoa(bin);
    }

    private fromBase64(raw: string): Uint8Array {
        const clean = raw.trim().replace(/-/g, '+').replace(/_/g, '/');
        const pad = clean.length % 4 === 0 ? clean : clean + '='.repeat(4 - (clean.length % 4));
        const bin = atob(pad);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }

    private sanitizeBucketId(raw: string): string {
        return raw.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 48) || 'chatroom';
    }

    private randomUuidV4(): string {
        const b = new Uint8Array(16);
        crypto.getRandomValues(b);
        b[6] = (b[6] & 0x0f) | 0x40;
        b[8] = (b[8] & 0x3f) | 0x80;
        const hex = Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('');
        return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }

    formatBytes(bytes: number): string {
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    }

    resolveIcon(ext: string): string {
        const map: Record<string, string> = {
            PDF: 'file-text',
            DOC: 'file-text',
            DOCX: 'file-text',
            XLS: 'file-text',
            XLSX: 'file-text',
            JPG: 'image',
            JPEG: 'image',
            PNG: 'image',
            WEBP: 'image',
            GIF: 'image',
            ZIP: 'archive',
            TXT: 'file-text'
        };
        return map[ext] || 'file';
    }
}
