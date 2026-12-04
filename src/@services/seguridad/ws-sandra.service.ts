import { Injectable, NgZone } from '@angular/core';


import { Subscription, Subject } from 'rxjs';
import { ApiService } from "@services/apicore/api.service";
import { SessionService, ConnectionStatus } from "@services/util/session.service";
import { MensajeService } from '@services/util/mensaje.service';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { ErrorModalComponent } from 'app/layout/components/error-modal/error-modal.component';
import Swal from 'sweetalert2';

interface IncomingMessage { // Para otros tipos de mensaje que no sean Ollama chunks
    message: string;
    id: string;
    from: string;
    to?: string;
    time?: string;
    status?: string;
    isAccepted?: boolean;
}



@Injectable({
    providedIn: 'root'
})
export class WsSandraService {


    public loading: boolean = false; // Indica si estamos esperando respuesta de Ollama
    public currentMessage: string = ''; // Mensaje actual en el input del usuario
    public messages: IncomingMessage[] = []; // Historial de mensajes mostrados en UI
    public chatroomMessages$: Subject<any> = new Subject<any>(); // Canal para el Chatroom

    public connectionStatus: ConnectionStatus = ConnectionStatus.DISCONNECTED;
    public ConnectionStatus = ConnectionStatus; // Hace el enum accesible en la plantilla HTML

    private userId: string = '';
    private userName: string = '';

    private wsMessagesSubscription!: Subscription;
    private wsStatusSubscription!: Subscription;
    private isErrorModalOpen = false;
    private lastExecPipeFinishKey = '';
    private lastExecPipeFinishTime = 0;

    // Propiedades para enviar mensajes directos a IDs de cliente (si aún las usas)
    msjx: string = '';
    idx: string = '';

    constructor(
        private sessionService: SessionService,
        private apiService: ApiService,
        private mensajeService: MensajeService,
        private modalService: NgbModal,
        private zone: NgZone
    ) { }


    Run(userName: string) {
        this.userId = localStorage.getItem('userId') || '';
        this.userName = userName

        // console.log('ChatComponent: userId obtenido:', this.userId);
        if (!this.userId) {
            console.error('ChatComponent: No se encontró userId.');
            return;
        }

        this.loadHistory(); // Carga el historial al iniciar

        // Evitar suscripciones duplicadas si Run() se invoca más de una vez
        if (this.wsMessagesSubscription) {
            this.wsMessagesSubscription.unsubscribe();
        }
        if (this.wsStatusSubscription) {
            this.wsStatusSubscription.unsubscribe();
        }

        // 1. Suscribirse a los mensajes del sessionService
        this.wsMessagesSubscription = this.sessionService.messages$.subscribe(
            (dataAsString) => {
                // Intenta parsear el JSON de los chunks de Ollama
                try {
                    const data = JSON.parse(dataAsString);
                    // console.log('ChatComponent: Mensaje WebSocket recibido y parseado:', data);

                    if (data && data.from === 'exec-pipe') {
                        if (data.type === 'dump_finished' || data.type === 'restore_finished') {
                            const finishKey = `${data.type}:${data.message?.file || ''}`;
                            const now = Date.now();
                            if (this.lastExecPipeFinishKey === finishKey && (now - this.lastExecPipeFinishTime) < 4000) {
                                return;
                            }
                            this.lastExecPipeFinishKey = finishKey;
                            this.lastExecPipeFinishTime = now;
                        }

                        let msj = data.message !== undefined ? data.message : ''
                        if (msj && msj.error !== undefined && msj.error !== '') {
                            this.ErrorMessage(msj.error)
                        }
                        if (data.type === 'restore_finished') {
                            this.OkMessage('El proceso de restauración ha finalizado correctamente')
                        }

                        this.mensajeService.progreso$.emit(data);
                    } else if (data && data.from === 'git-app') {
                        this.zone.run(() => {
                            this.mensajeService.progreso$.emit(data);
                        });
                    } else if (data && typeof data.content === 'string' && typeof data.done === 'boolean') {
                        const lastMessage = this.messages[this.messages.length - 1];
                        if (lastMessage && lastMessage.from === 'bot' && this.loading) {
                            lastMessage.message += data.content;
                        } else {
                            this.messages.push({ from: 'bot', message: data.content, id: this.userId });
                        }

                        if (data.done) {
                            console.log('ChatComponent: Respuesta de Ollama terminada.');
                            this.loading = false;
                            this.saveHistory();
                        }
                    } else if (data && typeof data.message === 'string' && typeof data.id === 'string' && typeof data.from === 'string') {
                        // Enviar al canal del Chatroom
                        this.chatroomMessages$.next({
                            type: data.type || "chat",
                            id: data.id,
                            message: data.message,
                            from: data.from,
                            status: data.status || "Cifrado",
                            time: data.time || new Date().toISOString(),
                            to: data.to || "xterm"
                        });
                        this.messages.push({
                            from: data.from,
                            message: data.message,
                            id: data.id,
                            to: data.to,
                            time: data.time || new Date().toISOString(),
                            status: data.status || "Cifrado"
                        });
                        this.loading = false;
                        this.saveHistory();
                    } else {
                        console.warn('ChatComponent: Mensaje WebSocket con formato inesperado:', dataAsString);
                        this.messages.push({ from: 'bot', message: String(dataAsString), id: this.userId });
                        this.loading = false;
                        this.saveHistory();
                    }
                } catch (e) {
                    // Error al parsear (podría ser un mensaje de texto plano o JSON inválido)
                    // console.error('ChatComponent: Error al parsear mensaje WebSocket:', e, 'Mensaje crudo:', dataAsString);
                    // this.messages.push({ from: 'bot', message: `Error de s ervidor: ${dataAsString.substring(0, 100)}...`, id: this.userId });
                    this.loading = false;
                    this.saveHistory();
                }
            },
            (error) => {
                // Maneja errores emitidos por el Subject de mensajes del servicio (ej. conexión irrecuperable)
                console.error('ChatComponent: Error del sessionService:', error);
                this.messages.push({ from: 'system', message: `Error fatal de conexión: ${error.message}`, id: 'system-error' });
                this.loading = false;
                this.saveHistory();
            }
        );

        // 2. Suscribirse al estado de la conexión del sessionService
        this.wsStatusSubscription = this.sessionService.connectionStatus$.subscribe(status => {
            this.connectionStatus = status;
            // console.log('ChatComponent: Estado de conexión actualizado:', ConnectionStatus[status]);

            if (status === ConnectionStatus.POSSIBLE_CERT_ERROR) {
                this.ShowCertErrorModal();
            }
        });

        // 3. Conectar al sessionService al iniciar el componente
        this.sessionService.connect(this.userId, this.userName);

        this.obtenerSesiones();
        // console.log('ChatComponent: Inicialización completa.');

    }

    // Nuevo método para cargar el historial desde localStorage.
    private loadHistory(): void {
        const historyString = localStorage.getItem('chat_history');
        if (historyString) {
            this.messages = JSON.parse(historyString);
        }
    }

    obtenerSesiones() {
        this.sessionService.getConnectedSessions().subscribe({
            next: (data) => {
                // console.log(data)
                //Va a contener un array de IDs de clientes conectados
            },
            error: (err) => {
                console.error('Error al obtener sesiones:', err);
            }
        });
    }


    // Método para enviar mensajes al servidor
    public sendMessage(): void {
        if (!this.currentMessage.trim()) {
            return;
        }

        const messageObject = {
            id: this.userId,
            message: this.currentMessage
        };
        const jsonMessage = JSON.stringify(messageObject);

        this.messages.push({ from: 'user', message: this.currentMessage, id: this.userId });
        this.loading = true; // Indica que estamos esperando respuesta de Ollama

        // Usa el servicio para enviar el mensaje
        this.sessionService.sendMessage(jsonMessage);

        this.currentMessage = '';
        this.saveHistory();

    }


    // Nuevo método para guardar el historial en localStorage.
    private saveHistory(): void {

        const historyString = JSON.stringify(this.messages);
        localStorage.setItem('chat_history', historyString);
    }

    /**
     * Guarda un mensaje en el historial persistente (chat_history)
     * @param msg Objeto de mensaje compatible con IncomingMessage
     */
    public saveChatroomMessage(msg: IncomingMessage): void {
        this.messages.push(msg);
        this.saveHistory();
    }



    sendMClient(): void {
        let data = {
            'clientId': this.idx,
            'message': this.msjx
        }

        this.idx = ''
        this.msjx = ''

        this.sessionService.sendConnectedSessions(data).subscribe({
            next: (data) => {
                console.log(data)
                this.loading = false;
            },
            error: (err) => {
                console.error('Error al enviar mensaje:', err)
                this.loading = false;
            }
        })
    }

    ErrorMessage(texto: string) {
        this.zone.run(() => {
            if (this.isErrorModalOpen) {
                return; // Evita abrir múltiples modales si ya hay uno abierto.
            }
            this.isErrorModalOpen = true;

            const modalRef = this.modalService.open(ErrorModalComponent, {
                centered: true,
                size: 'lg',
                backdrop: false, // 'static' para un fondo que no cierra el modal al hacer clic.
                keyboard: false,
                windowClass: 'fondo-modal' // Clase CSS para estilos personalizados.
            });

            modalRef.componentInstance.errorText = texto;

            // Nos aseguramos de resetear el flag cuando el modal se cierre por cualquier motivo.
            modalRef.result.then(
                () => { this.isErrorModalOpen = false; },
                () => { this.isErrorModalOpen = false; }
            );
        });
    }

    OkMessage(texto: string) {
        Swal.fire({
            title: 'Felicidades',
            text: texto,
            icon: 'success',
            confirmButtonColor: "#3085d6",
            confirmButtonText: "Aceptar",
            allowEscapeKey: true,
        }).then((result) => {

        });
    }

    ShowCertErrorModal(): void {
        this.zone.run(() => {
            let hostname = window.location.hostname;
            // Para ajustar subdominios
            if (hostname.startsWith('consola.')) {
                hostname = hostname.replace('consola.', '');
            }

            const targetUrl = `https://${hostname}:8443`;

            Swal.fire({
                title: '⚠️ Excepción de Seguridad Requerida',
                html: `
                    <div style="font-size: 15px; text-align: left; line-height: 1.5;">
                        <p>La conexión en tiempo real fue bloqueada por el entorno cerrado (iframe/sandbox).</p>
                        <p>El servidor local requiere autorizar un certificado <b>autofirmado</b> que tu navegador o entorno está rechazando.</p>
                        <br/>
                        <p><strong>Pasos para autorizar:</strong></p>
                        <ol style="margin-top: 5px;">
                            <li>Copia la dirección mostrada abajo (o usa el botón rojo).</li>
                            <li>Abre tu navegador (Chrome, Firefox, Safari) y pega esta dirección.</li>
                            <li>Selecciona <i>"Aceptar el riesgo y continuar"</i> o <i>"Configuración Avanzada &rarr; Continuar"</i>.</li>
                            <li>Vuelve a esta pantalla y recarga la interfaz por completo.</li>
                        </ol>
                        <div style="margin-top: 15px; display: flex; flex-direction: column; align-items: center; gap: 10px;">
                            <input type="text" id="certUrlInput" value="${targetUrl}" readonly style="width: 100%; text-align: center; padding: 10px; font-weight: bold; border: 1px solid #ccc; border-radius: 5px; background: #e9ecef; color: #495057; outline: none; box-shadow: inset 0 1px 3px rgba(0,0,0,0.1);">
                        </div>
                    </div>
                `,
                width: 650,
                icon: 'error',
                showConfirmButton: true,
                showCancelButton: true,
                confirmButtonColor: '#dc3545',
                cancelButtonColor: '#6c757d',
                confirmButtonText: '<i class="fa fa-copy"></i> Copiar Dirección e Intentar Abrir',
                cancelButtonText: 'Cerrar',
                allowOutsideClick: true,
            }).then((result) => {
                if (result.isConfirmed) {
                    try {
                        navigator.clipboard.writeText(targetUrl).catch(e => console.warn('No se pudo copiar: ', e));
                    } catch (e) { }

                    try {
                        window.open(targetUrl, '_blank');
                    } catch (e) {
                        console.error('No se pudo abrir la ventana, restricciones del iframe activas.');
                    }
                }
            });
        });
    }
}
