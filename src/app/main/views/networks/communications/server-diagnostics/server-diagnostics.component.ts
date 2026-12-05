import {
  ChangeDetectorRef,
  Component,
  Input,
  OnDestroy,
  OnInit,
  ViewEncapsulation,
} from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { firstValueFrom } from "rxjs";
import Swal from "sweetalert2";

import {
  ApiService,
  DiagnosticoComandoEstado,
  DiagnosticoComandosResponse,
  DiagnosticoRedScanResponse,
  DiagnosticoSistemaResponse,
  DiagnosticoURLCheckResultado,
} from "@services/apicore/api.service";

@Component({
  selector: "app-server-diagnostics",
  templateUrl: "./server-diagnostics.component.html",
  styleUrls: ["./server-diagnostics.component.scss"],
  encapsulation: ViewEncapsulation.None,
  standalone: true,
  imports: [CommonModule, FormsModule],
})
export class ServerDiagnosticsComponent implements OnInit, OnDestroy {
  @Input() dispositivosInventario: any[] = [];

  public subSeccion: "sistema" | "comandos" | "red" | "velocidad" = "sistema";

  // Estado Sistema
  public isLoadingSistema = false;
  public sistema: DiagnosticoSistemaResponse | null = null;
  public autoRefresh = false;
  private autoRefreshTimer: any = null;

  // Estado Comandos
  public isLoadingComandos = false;
  public comandosResp: DiagnosticoComandosResponse | null = null;
  public categoriaCmd = "todos";
  public filtroCmdTexto = "";
  public extraComandosInput = "";

  // Estado Escáner de Red TCP
  public isScanningRed = false;
  public scanIpsInput = "127.0.0.1";
  public scanPuertosInput = "80, 443, 22, 27017, 5432, 3306";
  public scanTimeoutMs = 1200;
  public scanResolverDns = true;
  public redScanResp: DiagnosticoRedScanResponse | null = null;

  // Estado Verificador URLs
  public isCheckingUrls = false;
  public urlsInput = "";
  public urlMetodo: "GET" | "HEAD" = "GET";
  public urlResultados: DiagnosticoURLCheckResultado[] = [];

  // Estado Velocímetro Cliente <-> Sandra
  public speedTestMB = 5;
  public isRunningSpeed = false;
  public speedPhase: "" | "download" | "upload" | "done" = "";
  public downloadResult: {
    mbps: number;
    mbPerSec: number;
    duracionMs: number;
    tamanoMB: number;
  } | null = null;
  public uploadResult: {
    mbps: number;
    mbPerSec: number;
    duracionMs: number;
    tamanoHumano: string;
  } | null = null;

  constructor(
    private apiService: ApiService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.cargarEstadoSistema();
  }

  ngOnDestroy(): void {
    this.detenerAutoRefresh();
  }

  cambiarSubSeccion(sec: "sistema" | "comandos" | "red" | "velocidad"): void {
    this.subSeccion = sec;
    if (sec === "comandos" && !this.comandosResp && !this.isLoadingComandos) {
      this.cargarComandos();
    }
  }

  // =========================================================================
  // 1. Estado del Sistema en Caliente
  // =========================================================================

  cargarEstadoSistema(): void {
    this.isLoadingSistema = true;
    this.apiService.DiagnosticoSistema(true).subscribe({
      next: (resp) => {
        this.sistema = resp;
        this.isLoadingSistema = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isLoadingSistema = false;
        this.notificarError(
          "No se pudo consultar el estado del servidor",
          err?.error?.error || err?.message,
        );
        this.cdr.detectChanges();
      },
    });
  }

  toggleAutoRefresh(): void {
    this.autoRefresh = !this.autoRefresh;
    if (this.autoRefresh) {
      this.autoRefreshTimer = setInterval(() => {
        if (!this.isLoadingSistema) {
          this.cargarEstadoSistema();
        }
      }, 15000);
    } else {
      this.detenerAutoRefresh();
    }
  }

  private detenerAutoRefresh(): void {
    if (this.autoRefreshTimer) {
      clearInterval(this.autoRefreshTimer);
      this.autoRefreshTimer = null;
    }
  }

  // =========================================================================
  // 2. Auditoría de Comandos Sandra
  // =========================================================================

  cargarComandos(): void {
    this.isLoadingComandos = true;
    const extras = (this.extraComandosInput || "")
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = extras.length > 0 ? { extra_comandos: extras } : undefined;

    this.apiService.DiagnosticoComandos(payload).subscribe({
      next: (resp) => {
        this.comandosResp = resp;
        this.isLoadingComandos = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isLoadingComandos = false;
        this.notificarError(
          "Error al auditar comandos de Sandra",
          err?.error?.error || err?.message,
        );
        this.cdr.detectChanges();
      },
    });
  }

  get categoriasComandos(): string[] {
    if (!this.comandosResp?.por_categoria) return [];
    return Object.keys(this.comandosResp.por_categoria).sort();
  }

  get comandosFiltrados(): DiagnosticoComandoEstado[] {
    const lista = this.comandosResp?.comandos || [];
    const q = (this.filtroCmdTexto || "").trim().toLowerCase();
    return lista.filter((c) => {
      if (this.categoriaCmd === "faltantes" && c.instalado && c.ejecutable) {
        return false;
      }
      if (
        this.categoriaCmd !== "todos" &&
        this.categoriaCmd !== "faltantes" &&
        c.categoria !== this.categoriaCmd
      ) {
        return false;
      }
      if (!q) return true;
      return (
        (c.nombre || "").toLowerCase().includes(q) ||
        (c.modulo_sandra || "").toLowerCase().includes(q) ||
        (c.ruta || "").toLowerCase().includes(q) ||
        (c.categoria || "").toLowerCase().includes(q)
      );
    });
  }

  // =========================================================================
  // 3. Escáner de Red TCP & Verificador de URLs
  // =========================================================================

  cargarIpsDesdeInventario(): void {
    const ips = Array.from(
      new Set(
        (this.dispositivosInventario || [])
          .map((d) => String(d?.host || "").trim())
          .filter(Boolean),
      ),
    );
    if (ips.length === 0) {
      this.notificarToast("info", "No hay IPs en el inventario actual");
      return;
    }
    this.scanIpsInput = ips.slice(0, 50).join("\n");
    this.notificarToast("success", `${Math.min(ips.length, 50)} IPs cargadas del inventario`);
  }

  ejecutarEscaneoRed(): void {
    const ips = (this.scanIpsInput || "")
      .split(/[\r\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (ips.length === 0) {
      this.notificarError("IPs requeridas", "Ingresa al menos una IP, hostname o rango CIDR.");
      return;
    }

    const puertos = (this.scanPuertosInput || "")
      .split(/[\s,;]+/)
      .map((p) => Number(p.trim()))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 65535);

    this.isScanningRed = true;
    this.apiService
      .DiagnosticoEscanearRed({
        ips,
        puertos: puertos.length > 0 ? puertos : undefined,
        timeout_ms: Number(this.scanTimeoutMs) || 1200,
        resolver_dns: this.scanResolverDns,
      })
      .subscribe({
        next: (resp) => {
          this.redScanResp = resp;
          this.isScanningRed = false;
          this.notificarToast(
            "success",
            `Escaneo completo: ${resp.activos}/${resp.total} activos en ${resp.duracion_ms} ms`,
          );
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.isScanningRed = false;
          this.notificarError(
            "Error en escaneo de red",
            err?.error?.error || err?.message,
          );
          this.cdr.detectChanges();
        },
      });
  }

  ejecutarVerificacionURLs(): void {
    const urls = (this.urlsInput || "")
      .split(/[\r\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (urls.length === 0) {
      this.notificarError("URLs requeridas", "Ingresa al menos una URL (http:// o https://).");
      return;
    }

    this.isCheckingUrls = true;
    this.apiService
      .DiagnosticoVerificarURL({
        urls,
        metodo: this.urlMetodo,
        timeout_ms: 6000,
        seguir_redirecciones: true,
      })
      .subscribe({
        next: (resp) => {
          this.urlResultados = Array.isArray(resp?.resultados)
            ? resp.resultados
            : resp?.url
              ? [resp]
              : [];
          this.isCheckingUrls = false;
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.isCheckingUrls = false;
          this.notificarError(
            "Error verificando URLs",
            err?.error?.error || err?.message,
          );
          this.cdr.detectChanges();
        },
      });
  }

  // =========================================================================
  // 4. Velocímetro de Red (Cliente <-> Sandra)
  // =========================================================================

  async ejecutarPruebaVelocidad(): Promise<void> {
    if (this.isRunningSpeed) return;
    this.isRunningSpeed = true;
    this.downloadResult = null;
    this.uploadResult = null;

    try {
      // Fase 1: Descarga
      this.speedPhase = "download";
      this.cdr.detectChanges();
      const t0 = performance.now();
      const blob = await firstValueFrom(
        this.apiService.DiagnosticoVelocidadDownload(this.speedTestMB),
      );
      const durMs = Math.max(1, performance.now() - t0);
      const bytes = blob.size || this.speedTestMB * 1024 * 1024;
      const seg = durMs / 1000;
      this.downloadResult = {
        mbps: Math.round(((bytes * 8) / (seg * 1_000_000)) * 100) / 100,
        mbPerSec: Math.round((bytes / (seg * 1024 * 1024)) * 100) / 100,
        duracionMs: Math.round(durMs * 100) / 100,
        tamanoMB: Math.round((bytes / (1024 * 1024)) * 100) / 100,
      };

      // Fase 2: Subida
      this.speedPhase = "upload";
      this.cdr.detectChanges();
      const uploadBytes = new Uint8Array(this.speedTestMB * 1024 * 1024);
      const uploadBlob = new Blob([uploadBytes], {
        type: "application/octet-stream",
      });
      const ulResp = await firstValueFrom(
        this.apiService.DiagnosticoVelocidadUpload(uploadBlob),
      );
      this.uploadResult = {
        mbps: ulResp.upload_mbps,
        mbPerSec: ulResp.upload_mb_s,
        duracionMs: ulResp.duracion_ms,
        tamanoHumano: ulResp.tamano_humano,
      };
      this.speedPhase = "done";
      this.notificarToast("success", "Prueba de velocidad completada");
    } catch (err: any) {
      this.speedPhase = "";
      this.notificarError(
        "Error en prueba de velocidad",
        err?.error?.error || err?.message,
      );
    } finally {
      this.isRunningSpeed = false;
      this.cdr.detectChanges();
    }
  }

  // =========================================================================
  // Utilidades
  // =========================================================================

  copiar(texto: string | undefined): void {
    if (!texto) return;
    navigator.clipboard?.writeText(texto).then(() => {
      this.notificarToast("success", "Copiado al portapapeles");
    });
  }

  private notificarToast(icon: "success" | "info" | "warning", title: string): void {
    Swal.fire({
      toast: true,
      position: "top-end",
      icon,
      title,
      showConfirmButton: false,
      timer: 2200,
    });
  }

  private notificarError(titulo: string, detalle?: string): void {
    Swal.fire({
      icon: "error",
      title: titulo,
      text: detalle || "Verifica la conexión con el núcleo Sandra.",
      confirmButtonColor: "#6e5fa8",
    });
  }
}
