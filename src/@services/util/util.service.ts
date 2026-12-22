import { Injectable } from '@angular/core';
import Swal from 'sweetalert2';
import { Sha256Service } from './sha256';
import { environment } from 'environments/environment';


@Injectable({
  providedIn: 'root'
})
export class UtilService {


  //
  constructor(private sha256: Sha256Service) {

  }


  /**
   * Fecha Actual del sistema desde la application
   * @param dias sumar dias a la fecha actual 
   * @returns retorna la fecha actual del sistema en formato YYYY-MM-DD
   */
  FechaActual(dias : number = 0): string {
    let date = new Date()

    if (dias > 0) date.setDate(date.getDate() + dias)

    let output = date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
    return output
  }
  //retorna fecha en formato Dia/Mes/Anio
  ConvertirFecha(fecha: any): string {
    return fecha.year + '-' + + fecha.month + '-' + fecha.day
  }

  alertConfirmMini(icon: any, title: any, timer: number = 3000) {
    if (Swal.isVisible()) {
      Swal.close();
    }
    (document.activeElement as HTMLElement)?.blur();
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: icon || 'info',
      title: title || '',
      showConfirmButton: false,
      showCloseButton: true,
      timer: timer || 3000,
      timerProgressBar: true,
      didOpen: (toast) => {
        toast.style.cursor = 'pointer';
        toast.addEventListener('click', (e: MouseEvent) => {
          if (!(e.target as HTMLElement).closest('.swal2-close')) {
            Swal.close();
          }
        });
      }
    });
  }


  FechaMomentActual(){
    return new Intl.DateTimeFormat('es-419', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(new Date());
  }

  FechaMoment(fecha: any) {
    const d = fecha ? new Date(fecha) : new Date();
    return new Intl.DateTimeFormat('es-419', {
      dateStyle: 'full',
      timeStyle: 'short',
      hour12: true,
    }).format(d);
  }

  FechaMomentLL(fecha: any) {
    const d = fecha ? new Date(fecha) : new Date();
    return new Intl.DateTimeFormat('es-419', { dateStyle: 'long' }).format(d);
  }

  FechaMomentL(fecha: any) {
    const d = fecha ? new Date(fecha) : new Date();
    return new Intl.DateTimeFormat('es-419', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
  }

  FechaMomentLLL(fecha: any) {
    const d = fecha ? new Date(fecha) : new Date();
    return new Intl.DateTimeFormat('es-419', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
  }


  Semillero(id: string): string {
    var f = new Date()
    var anio = f.getFullYear().toString().substring(2, 4)
    var mes = this.zfill((f.getMonth() + 1).toString(), 2)
    var dia = this.zfill(f.getDate().toString(), 2)
    return anio + mes + dia + '-' + this.zfill(id, 5)
  }

  public zfill(number, width) {
    var numberOutput = Math.abs(number); /* Valor absoluto del número */
    var length = number.toString().length; /* Largo del número */
    var zero = "0"; /* String de cero */

    if (width <= length) {
      if (number < 0) {
        return ("-" + numberOutput.toString());
      } else {
        return numberOutput.toString();
      }
    } else {
      if (number < 0) {
        return ("-" + (zero.repeat(width - length)) + numberOutput.toString());
      } else {
        return ((zero.repeat(width - length)) + numberOutput.toString());
      }
    }


  }

  //convertir cadena a minuscula y sin carateres especiales
  ConvertirCadena(cadena: string): string {
    return cadena.toLowerCase().replace(/á/g, "a").replace(/ê/g, "i").replace(/í/g, "i").replace(/ó/g, "o").replace(/ú/g, "u")
  }

   /**
   * Generar Unico ID
   * @returns string
   */
   GenerarUnicId () : string {
    return Math.random().toString(36).substr(2, 18);
  }


  AlertMini(position: any, icon: any, title: any, timer: number = 3000) {
    if (Swal.isVisible()) {
      Swal.close();
    }

    (document.activeElement as HTMLElement)?.blur();
    Swal.fire({
      toast: true,
      position: position || 'top-end',
      icon: icon || 'info',
      title: title || '',
      showConfirmButton: false,
      showCloseButton: true,
      timer: timer || 3000,
      timerProgressBar: true,
      didOpen: (toast) => {
        toast.style.cursor = 'pointer';
        // Permite descartar de inmediato al hacer clic en el toast sin interferir con el botón cerrar
        toast.addEventListener('click', (e: MouseEvent) => {
          if (!(e.target as HTMLElement).closest('.swal2-close')) {
            Swal.close();
          }
        });
      }
    });
  }

  /**
   * Diálogo de confirmación maestro con estilo pastel minimalista
   */
  async ConfirmPastel(
    title: string,
    text: string = '',
    confirmText: string = 'Confirmar',
    cancelText: string = 'Cancelar',
    icon: any = 'question'
  ): Promise<boolean> {
    (document.activeElement as HTMLElement)?.blur();
    const res = await Swal.fire({
      title: title,
      text: text,
      icon: icon,
      showCancelButton: true,
      confirmButtonText: confirmText,
      cancelButtonText: cancelText,
      reverseButtons: true,
    });
    return res.isConfirmed;
  }

   // Generador UUID v4 compatible con navegadores
  uuidv4(): string {
    let id = localStorage.getItem('userId');
    if (!id) {
      id = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
        const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
      }); // Genera un ID universal único
      localStorage.setItem('userId', id);
    }
    return id;
  }

  sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Obtiene la aplicación activa verificando si coincide con environment.ID o devuelve la primera.
   */
  obtenerAplicacionPorId(aplicaciones: any[]): any {
    if (!Array.isArray(aplicaciones) || aplicaciones.length === 0) return null;
    return (
      aplicaciones.find(
        (app: any) => (app?.id ?? app?.ID) === environment.ID
      ) ?? aplicaciones[0]
    );
  }

  /**
   * Ordena el arreglo ubicando prioritariamente en el índice 0 la aplicación coincidente con environment.ID.
   */
  ordenarAplicacionesPorId(aplicaciones: any[]): any[] {
    if (!Array.isArray(aplicaciones) || aplicaciones.length <= 1) {
      return aplicaciones || [];
    }

    const index = aplicaciones.findIndex(
      (app: any) => (app?.id ?? app?.ID) === environment.ID
    );

    if (index > 0) {
      const [appTarget] = aplicaciones.splice(index, 1);
      aplicaciones.unshift(appTarget);
    }

    return aplicaciones;
  }
}
