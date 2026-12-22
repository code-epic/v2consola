
import { Injectable } from '@angular/core';
import { HttpInterceptor, HttpRequest, HttpHandler, HttpEvent, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { Observable, throwError, from } from 'rxjs';
import { catchError, switchMap, tap } from 'rxjs/operators';
import { Router } from '@angular/router';
import Swal from 'sweetalert2';
import { environment } from 'environments/environment';
import { Sha256Service } from '@services/util/sha256';
import { SandraPriorityToastService } from '@services/util/sandra-priority-toast.service';

@Injectable({
  providedIn: 'root'
})
export class AuthInterceptorService implements HttpInterceptor {

  private readonly PUBLIC_APP_ID = environment.publicAppId;

  constructor(
    private router: Router,
    private sha256: Sha256Service,
    private priorityToast: SandraPriorityToastService
  ) { }

  private extraerFuncionContexto(req: HttpRequest<any>): string {
    const body = req.body;
    if (!body) return '';
    if (typeof body === 'object' && !(body instanceof FormData)) {
      return String(body.funcion || body.Funcion || '').trim();
    }
    if (typeof body === 'string') {
      const trimmed = body.trim();
      if (trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed);
          return String(parsed?.funcion || parsed?.Funcion || '').trim();
        } catch {
          return '';
        }
      }
    }
    return '';
  }

  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {

    if (req.headers.has('X-Skip-Interceptor')) {
      const cleanReq = req.clone({
        headers: req.headers.delete('X-Skip-Interceptor')
      });
      return next.handle(cleanReq);
    }

    const token: string = sessionStorage.getItem('token') || '';
    const timestamp = req.headers.get('X-Timestamp') || Date.now().toString();
    const apiKey = req.headers.get('Web-Api-Key') || req.headers.get('Web-API-key') || this.PUBLIC_APP_ID;
    const funcionContexto = this.extraerFuncionContexto(req);

    // Serializar el cuerpo exactamente como lo enviará HttpClient para que coincida con bodyBytes en Go
    const bodyStr =
      req.body === null || req.body === undefined || req.method === 'GET' || req.body instanceof FormData
        ? ''
        : typeof req.body === 'string'
          ? req.body
          : JSON.stringify(req.body);

    const payload = bodyStr + timestamp;

    return from(this.sha256.hmac(payload, apiKey)).pipe(
      switchMap(signature => {
        const setHeaders: Record<string, string> = {
          'Web-Api-Key': apiKey,
          'X-Signature': signature,
          'X-Timestamp': timestamp,
        };

        // Preservar Authorization si la petición ya definió uno (ej. token temporal 2FA)
        if (!req.headers.has('Authorization') && token) {
          setHeaders['Authorization'] = `Bearer ${token}`;
        }

        const secureReq = req.clone({ setHeaders });
        return this.procesarPeticion(secureReq, next, funcionContexto);
      })
    );
  }

  // Evaluación global de respuestas (HTTP 200 con errores lógicos y errores HTTP 4xx/5xx)
  private procesarPeticion(
    request: HttpRequest<any>,
    next: HttpHandler,
    funcionContexto: string
  ): Observable<HttpEvent<any>> {
    return next.handle(request).pipe(
      tap((event) => {
        if (event instanceof HttpResponse) {
          this.priorityToast.evaluarRespuesta(event.body, funcionContexto);
        }
      }),
      catchError((err: HttpErrorResponse) => {
        const handledByPriorityToast = this.priorityToast.evaluarRespuesta(err.error, funcionContexto);
        const serverMsg = typeof err.error === 'object' ? err.error?.msj : (typeof err.error === 'string' ? err.error : '');
        switch (err.status) {
          case 401:
            this.cerrar(serverMsg || 'Sesión expirada');
            break;
          case 402:
            // this.cerrar('Pago requerido');
            break;
          case 403:
            if (!handledByPriorityToast && !serverMsg) {
              this.cerrar('Acceso denegado');
            } else {
              console.error('Error 403:', err);
            }
            break;
          case 504:
            this.cerrar('Error de conexión con el servidor');
            break;
        }
        return throwError(() => err);
      })
    );
  }

  cerrar(msj: string) {
    Swal.fire({
      title: 'Alerta',
      text: msj,
      icon: 'error',
      showCancelButton: false,
      confirmButtonColor: '#3085d6',
      confirmButtonText: 'Gracias por su tiempo!'
    }).then((result) => {
      if (result.isConfirmed) {
        this.router.navigate(['/miscellaneous/logout'])
      }
    })

  }
}