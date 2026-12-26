export type PeerTransportCapability = 'Web' | 'SDC' | 'SSE' | 'MIAP 1.0';
export type PeerPresenceState = 'available' | 'in_private_channel' | 'away';

export interface ConnectedPeer {
    id: string;
    login: string;
    name: string;
    displayName: string;
    role: string;
    domain: string;
    mac_address: string;
    remote_addr: string;
    status: 'online' | 'busy' | 'offline';
    presence: PeerPresenceState;
    transports: PeerTransportCapability[];
    miapCapable: boolean;
}

export const MIAP_FLAG_TEXT = 0x00;
export const MIAP_FLAG_ACK = 0x01;
export const MIAP_FLAG_SIGNAL = 0x02;
export const MIAP_FLAG_SECRET = 0x04;
export const MIAP_FLAG_FILE_REF = 0x08;

export interface MiapTextPayload {
    v: 1;
    kind: 'text';
    body: string;
    sent_at: number;
}

export interface MiapSecretPayload {
    v: 1;
    kind: 'secret';
    label: string;
    secret_kind: 'key' | 'password' | 'token' | 'seed';
    /** En reposo en RAM se conserva ofuscado/cifrado en Uint8Array, nunca en storage */
    value: string;
    ttl_reveal_sec: number;
    auto_clear_clipboard_sec: number;
    sent_at: number;
}

export interface MiapFileRefPayload {
    v: 1;
    kind: 'file_ref';
    bucket_id: string;
    object_name: string;
    ruta?: string;
    trx?: string;
    orig_name: string;
    orig_mime: string;
    size_plain: number;
    size_cipher: number;
    sha256_plain: string;
    sha256_cipher: string;
    dek_b64: string;
    nonce_b64: string;
    cipher: 'AES-256-GCM';
    sent_at: number;
}

export interface MiapAckPayload {
    v: 1;
    kind: 'ack';
    ack_msg_id: string;
    sent_at: number;
}

export interface MiapSignalPayload {
    v: 1;
    kind: 'typing';
    active: boolean;
    sent_at: number;
}

export type MiapPayloadV1 =
    | MiapTextPayload
    | MiapSecretPayload
    | MiapFileRefPayload
    | MiapAckPayload
    | MiapSignalPayload;

export interface MiapInviteSignal {
    session_id: string;
    from_login: string;
    from_name?: string;
    from_role?: string;
    from_domain?: string;
    from_transport?: string;
    issued_at: number;
}

export type MiapChannelLifecycleState =
    | 'idle'
    | 'negotiating'
    | 'awaiting_peer'
    | 'active_e2ee'
    | 'rotating'
    | 'suspended'
    | 'unauthorized'
    | 'error';

export interface MiapSessionSnapshot {
    state: MiapChannelLifecycleState;
    sessionId: string;
    peerLogin: string;
    peerName: string;
    peerRole: string;
    peerDomain: string;
    engine: 'rust-sdc' | 'webcrypto-ram';
    transport: 'SDC-WSS' | 'MIAP-SSE';
    fingerprintSas: string;
    role: 'initiator' | 'responder' | '';
    epoch: number;
    txCount: number;
    rxCount: number;
    rttMs: number | null;
    integrityAlerts: number;
    errorCode?: number;
    errorMessage?: string;
}

export interface VolatileSecretBox {
    label: string;
    secretKind: 'key' | 'password' | 'token' | 'seed';
    /** Clave XOR efímera por mensaje para evitar strings en texto plano persistentes en heap V8 */
    maskKey: Uint8Array;
    maskedBytes: Uint8Array;
    ttlRevealSec: number;
    autoClearClipboardSec: number;
}

export interface ChatAttachmentInfo {
    bucketId: string;
    objectName: string;
    origName: string;
    origMime: string;
    sizeBytes: number;
    sizeLabel: string;
    extension: string;
    icon: string;
    isEncryptedMiap: boolean;
    miapRef?: MiapFileRefPayload;
}

export interface ChatroomRichMessage {
    id: string;
    msgIdHex?: string;
    sender: string;
    text: string;
    displayedText?: string;
    timestamp: Date;
    type: 'sent' | 'received' | 'system';
    status?: string;
    isAccepted?: boolean;
    isPrivateMiap?: boolean;
    epoch?: number;
    secretBox?: VolatileSecretBox;
    attachment?: ChatAttachmentInfo;
    integrityFailed?: boolean;
}
