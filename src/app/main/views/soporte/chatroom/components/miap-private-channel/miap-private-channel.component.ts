import {
    ChangeDetectorRef,
    Component,
    ElementRef,
    EventEmitter,
    Input,
    OnChanges,
    OnDestroy,
    Output,
    SimpleChanges,
    ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { UtilService } from '@services/util/util.service';
import {
    ChatroomRichMessage,
    ConnectedPeer,
    MiapInviteSignal,
    MiapSessionSnapshot,
} from '../../models/miap-chatroom.models';
import { MiapSessionOrchestratorService } from '../../services/miap-session-orchestrator.service';
import { EncryptedFilebucketService } from '../../services/encrypted-filebucket.service';

@Component({
    selector: 'app-miap-private-channel',
    standalone: true,
    imports: [CommonModule, ReactiveFormsModule],
    templateUrl: './miap-private-channel.component.html',
    styleUrls: ['./miap-private-channel.component.scss'],
})
export class MiapPrivateChannelComponent implements OnChanges, OnDestroy {
    @Input() peer: ConnectedPeer | null = null;
    @Input() selfIdentity: { login: string; name: string; role: string; domain: string } = {
        login: 'sistema',
        name: 'Sistema',
        role: 'Operador',
        domain: 'sandra.core',
    };
    @Input() pendingInvite: MiapInviteSignal | null = null;

    @Output() acceptInvite = new EventEmitter<MiapInviteSignal>();
    @Output() rejectInvite = new EventEmitter<void>();
    @Output() channelStateChange = new EventEmitter<MiapSessionSnapshot>();

    @ViewChild('privateScroll') private privateScroll?: ElementRef<HTMLElement>;
    @ViewChild('privateFileInput') private privateFileInput?: ElementRef<HTMLInputElement>;

    private readonly destroy$ = new Subject<void>();

    snapshot: MiapSessionSnapshot;
    messages: ChatroomRichMessage[] = [];

    messageCtrl = new FormControl('');
    showSecretComposer = false;
    secretLabelCtrl = new FormControl('Secreto operativo');
    secretKindCtrl = new FormControl<'password' | 'token' | 'key' | 'seed'>('password');
    secretValueCtrl = new FormControl('');
    secretTtlCtrl = new FormControl(10);
    secretClipboardTtlCtrl = new FormControl(15);

    revealSecretId: string | null = null;
    revealSecretValue = '';
    private revealSecretTimer: any = null;

    isUploading = false;
    uploadProgress = 0;

    showSecurityCard = false;
    loadingAttachmentIds = new Set<string>();
    private readonly inlineImageUrls = new Map<string, SafeResourceUrl>();
    private readonly rawImageObjectUrls = new Set<string>();

    constructor(
        private miap: MiapSessionOrchestratorService,
        private fileBucketService: EncryptedFilebucketService,
        private utilService: UtilService,
        private sanitizer: DomSanitizer,
        private cdr: ChangeDetectorRef
    ) {
        this.snapshot = this.miap.currentSnapshot;
        this.miap.snapshot$
            .pipe(takeUntil(this.destroy$))
            .subscribe((snap) => {
                this.snapshot = snap;
                if (snap.state !== 'active_e2ee') {
                    this.closePreviewModal();
                    this.clearInlinePreviews();
                }
                if (snap.state === 'idle') {
                    this.hideRevealedSecret();
                    this.showSecretComposer = false;
                }
                this.refreshMessages();
                this.channelStateChange.emit(snap);
                this.cdr.markForCheck();
            });

        this.miap.messagesChanged$
            .pipe(takeUntil(this.destroy$))
            .subscribe((peerLogin) => {
                if (this.peerKey && peerLogin.toLowerCase() === this.peerKey) {
                    this.refreshMessages();
                    this.cdr.detectChanges();
                    this.scrollToBottom();
                }
            });
    }

    ngOnChanges(changes: SimpleChanges): void {
        if (changes['peer']) {
            this.refreshMessages();
            this.hideRevealedSecret();
        }
    }

    ngOnDestroy(): void {
        this.destroy$.next();
        this.destroy$.complete();
        this.hideRevealedSecret();
    }

    get peerKey(): string {
        return (this.peer?.login || this.peer?.name || '').trim().toLowerCase();
    }

    get isActiveForPeer(): boolean {
        if (!this.peerKey || this.snapshot.state === 'idle') return false;
        return (this.snapshot.peerLogin || '').trim().toLowerCase() === this.peerKey;
    }

    get isE2eeReady(): boolean {
        return this.isActiveForPeer && this.snapshot.state === 'active_e2ee';
    }

    get stateLabel(): string {
        if (!this.isActiveForPeer) return 'Canal privado inactivo';
        switch (this.snapshot.state) {
            case 'awaiting_peer':
                return 'Esperando aceptación del par (awaiting_peer)';
            case 'negotiating':
                return 'Negociando claves X25519 (negotiating)';
            case 'rotating':
                return 'Rotando clave efímera...';
            case 'active_e2ee':
                return `E2EE Activo · SAS ${this.snapshot.fingerprintSas || '—'} · e${this.snapshot.epoch ?? 1}`;
            case 'suspended':
                return 'Canal privado suspendido';
            case 'unauthorized':
                return 'No autorizado para canal MIAP';
            case 'error':
                return this.snapshot.errorMessage || 'Error en canal privado';
            default:
                return 'Canal privado inactivo';
        }
    }

    refreshMessages(): void {
        if (!this.peerKey) {
            this.messages = [];
            return;
        }
        this.messages = [...this.miap.getPrivateHistory(this.peerKey)];
    }

    async startChannel(): Promise<void> {
        if (!this.peer) return;
        try {
            await this.miap.startPrivateChannel(this.peer, this.selfIdentity);
            this.refreshMessages();
            this.utilService.AlertMini('top-end', 'success', 'Invitación MIAP 1.0 enviada. Esperando par...', 2500);
        } catch (e: any) {
            this.utilService.AlertMini('top-end', 'error', e?.message || 'No se pudo iniciar el canal privado MIAP.', 3800);
        }
        this.cdr.markForCheck();
    }

    async closeChannel(): Promise<void> {
        await this.miap.destroyActiveSession(true);
        this.hideRevealedSecret();
        this.showSecretComposer = false;
        this.refreshMessages();
        this.cdr.markForCheck();
    }

    sendText(): void {
        const msg = String(this.messageCtrl.value || '').trim();
        if (!msg) return;
        if (!this.isE2eeReady) {
            this.utilService.AlertMini('top-end', 'warning', 'El túnel E2EE aún está esperando emparejamiento con el par.', 3000);
            return;
        }
        this.messageCtrl.setValue('');
        void this.miap.sendEncryptedText(msg, this.selfIdentity.name).catch((e: any) => {
            this.utilService.AlertMini('top-end', 'error', e?.message || 'No se pudo enviar mensaje cifrado MIAP.', 3500);
            this.cdr.markForCheck();
        });
    }

    toggleSecretComposer(): void {
        this.showSecretComposer = !this.showSecretComposer;
    }

    async sendSecret(): Promise<void> {
        const value = String(this.secretValueCtrl.value || '');
        if (!value.trim()) return;
        if (!this.isE2eeReady) {
            this.utilService.AlertMini('top-end', 'warning', 'Espera a que el túnel E2EE esté activo antes de enviar secretos.', 3000);
            return;
        }
        try {
            await this.miap.sendEncryptedSecret(
                {
                    label: String(this.secretLabelCtrl.value || 'Secreto protegido'),
                    secretKind: (this.secretKindCtrl.value || 'password'),
                    value,
                    ttlRevealSec: Number(this.secretTtlCtrl.value || 10),
                    autoClearClipboardSec: Number(this.secretClipboardTtlCtrl.value || 15),
                },
                this.selfIdentity.name
            );
            this.secretValueCtrl.setValue('');
            this.showSecretComposer = false;
        } catch (e: any) {
            this.utilService.AlertMini('top-end', 'error', e?.message || 'No se pudo enviar secreto MIAP.', 3800);
        }
        this.cdr.markForCheck();
    }

    triggerFileUpload(): void {
        if (!this.isE2eeReady) {
            this.utilService.AlertMini('top-end', 'warning', 'Empareja el canal E2EE para transferir archivos opacos.', 3000);
            return;
        }
        this.privateFileInput?.nativeElement?.click();
    }

    handleFileUpload(event: Event): void {
        const input = event.target as HTMLInputElement | null;
        const file = input?.files?.[0];
        if (!file) return;

        this.isUploading = true;
        this.uploadProgress = 0;

        void this.miap
            .sendEncryptedFile(file, this.selfIdentity.name, (pct) => {
                this.uploadProgress = pct;
                this.cdr.markForCheck();
            })
            .catch((e: any) => {
                this.utilService.AlertMini('top-end', 'error', e?.message || 'No se pudo enviar archivo cifrado MIAP.', 3800);
            })
            .finally(() => {
                this.isUploading = false;
                this.uploadProgress = 0;
                if (input) input.value = '';
                this.cdr.markForCheck();
            });
    }

    revealSecret(msg: ChatroomRichMessage): void {
        if (!msg.secretBox) return;
        this.hideRevealedSecret();
        this.revealSecretId = msg.id;
        this.revealSecretValue = this.miap.unmaskSecretString(msg.secretBox);
        this.revealSecretTimer = setTimeout(() => this.hideRevealedSecret(), (msg.secretBox.ttlRevealSec || 10) * 1000);
    }

    hideRevealedSecret(): void {
        if (this.revealSecretTimer) {
            clearTimeout(this.revealSecretTimer);
            this.revealSecretTimer = null;
        }
        this.revealSecretValue = '';
        this.revealSecretId = null;
    }

    async copySecret(msg: ChatroomRichMessage): Promise<void> {
        if (!msg.secretBox) return;
        try {
            await this.miap.copySecretSecurely(msg.secretBox);
            this.utilService.AlertMini(
                'top-end',
                'success',
                `Secreto copiado. Limpieza automática en ${msg.secretBox.autoClearClipboardSec}s.`,
                2500
            );
        } catch (e: any) {
            this.utilService.AlertMini('top-end', 'error', e?.message || 'No se pudo copiar el secreto.', 3000);
        }
    }

    isImageAttachment(msg: ChatroomRichMessage): boolean {
        const att = msg.attachment;
        if (!att) return false;
        const mime = (att.origMime || '').toLowerCase();
        const ext = (att.extension || '').toLowerCase();
        return mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext);
    }

    inlineImageFor(msg: ChatroomRichMessage): SafeResourceUrl | null {
        const existing = this.inlineImageUrls.get(msg.id);
        if (existing) return existing;
        if (this.isE2eeReady && msg.attachment?.miapRef && this.isImageAttachment(msg)) {
            void this.hydrateInlineImage(msg);
        }
        return null;
    }

    private async hydrateInlineImage(msg: ChatroomRichMessage): Promise<void> {
        if (!msg.attachment?.miapRef || this.inlineImageUrls.has(msg.id)) return;
        try {
            const { plainBytes, objectUrl } = await this.fileBucketService.downloadAndDecryptMiapFile(msg.attachment.miapRef);
            plainBytes.fill(0);
            this.rawImageObjectUrls.add(objectUrl);
            this.inlineImageUrls.set(msg.id, this.sanitizer.bypassSecurityTrustResourceUrl(objectUrl));
            this.cdr.markForCheck();
        } catch {}
    }

    private clearInlinePreviews(): void {
        for (const u of this.rawImageObjectUrls) {
            try { URL.revokeObjectURL(u); } catch {}
        }
        this.rawImageObjectUrls.clear();
        this.inlineImageUrls.clear();
    }

    isUnknownFormat(msg: ChatroomRichMessage): boolean {
        const att = msg.attachment;
        if (!att) return false;
        const mime = (att.origMime || '').toLowerCase();
        const ext = (att.extension || '').toLowerCase();
        return this.classifyPreviewKind(mime, ext) === 'binary';
    }

    attachmentIconClass(msg: ChatroomRichMessage): string {
        const att = msg.attachment;
        if (!att) return 'fa fa-file-o';
        const mime = (att.origMime || '').toLowerCase();
        const ext = (att.extension || '').toLowerCase();
        if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return 'fa fa-file-archive-o text-warning';
        const kind = this.classifyPreviewKind(mime, ext);
        switch (kind) {
            case 'image': return 'fa fa-file-image-o text-info';
            case 'pdf': return 'fa fa-file-pdf-o text-danger';
            case 'audio': return 'fa fa-file-audio-o text-warning';
            case 'video': return 'fa fa-file-video-o text-primary';
            case 'text': return 'fa fa-file-text-o text-success';
            default: return 'fa fa-file-o text-secondary';
        }
    }

    async downloadAttachment(msg: ChatroomRichMessage): Promise<void> {
        const att = msg.attachment;
        if (!att?.miapRef || this.loadingAttachmentIds.has(msg.id)) return;
        if (!this.isE2eeReady) {
            this.utilService.AlertMini('top-end', 'warning', 'El canal privado debe estar activo para visualizar archivos en memoria.', 3000);
            return;
        }
        this.loadingAttachmentIds.add(msg.id);
        this.cdr.markForCheck();
        try {
            const { plainBytes, objectUrl } = await this.fileBucketService.downloadAndDecryptMiapFile(att.miapRef);
            plainBytes.fill(0);
            const mime = (att.origMime || 'application/octet-stream').toLowerCase();
            const ext = (att.extension || '').toLowerCase();
            const kind = this.classifyPreviewKind(mime, ext);
            if (kind === 'binary') {
                const a = document.createElement('a');
                a.href = objectUrl;
                a.download = att.origName || 'archivo.bin';
                a.click();
            } else {
                const targetUrl = kind === 'pdf' ? `${objectUrl}#toolbar=0&navpanes=0` : objectUrl;
                window.open(targetUrl, '_blank', 'noopener');
            }
        } catch (e: any) {
            this.utilService.AlertMini('top-end', 'error', e?.message || 'No se pudo descifrar el archivo MIAP.', 3800);
        } finally {
            this.loadingAttachmentIds.delete(msg.id);
            this.cdr.markForCheck();
        }
    }

    closePreviewModal(): void {
        this.clearInlinePreviews();
    }

    private classifyPreviewKind(mime: string, ext: string): 'image' | 'pdf' | 'audio' | 'video' | 'text' | 'binary' {
        if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) return 'image';
        if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
        if (mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'aac'].includes(ext)) return 'audio';
        if (mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv'].includes(ext)) return 'video';
        if (mime.startsWith('text/') || mime === 'application/json' || ['txt', 'json', 'log', 'md', 'csv', 'xml', 'ini'].includes(ext)) return 'text';
        return 'binary';
    }

    clearVolatileHistory(): void {
        if (!this.peerKey) return;
        this.miap.clearPrivateHistory(this.peerKey);
        this.refreshMessages();
    }

    private scrollToBottom(): void {
        try {
            const el = this.privateScroll?.nativeElement;
            if (el) el.scrollTop = el.scrollHeight;
        } catch {}
    }
}
