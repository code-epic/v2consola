import { Injectable, NgZone, signal } from '@angular/core';
import { Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import {
  SANDRA_MODULE_GUIDES,
  SandraModuleGuide,
  SandraModuleSubTopic,
} from './sandra-module-guides.data';

export type GuideTone = 'green' | 'yellow' | 'orange' | 'red' | 'info' | 'violet';

export interface SandraGuidePoint {
  label: string;
  desc: string;
  tone?: GuideTone;
}

export interface SandraGuideTopic {
  id: string;
  category: string;
  shortTitle: string;
  icon: string;
  badge: string;
  title: string;
  summary: string;
  routePrefixes: string[];
  quickRoute?: string;
  quickRouteLabel?: string;
  keywords: string[];
  points: SandraGuidePoint[];
  steps?: string[];
  actionTip: string;
}

export interface SandraGuideState {
  isOpen: boolean;
  mode: 'global' | 'module';
  moduleId: string | null;
  activeTopicId: string;
  currentRouteTopicId: string;
}

@Injectable({
  providedIn: 'root',
})
export class SandraGuideService {
  public readonly topics: SandraGuideTopic[] = [
    {
      id: 'overview',
      category: 'Plataforma',
      shortTitle: '¿Qué es Sandra?',
      icon: 'compass',
      badge: 'VISIÓN GENERAL',
      title: 'Consola de Control Sandra Core (Layer-7)',
      summary:
        'Sandra es el orquestador central de APIs, integraciones bancarias AS400/SQL/NoSQL, seguridad WAF Layer-7, automatización Workflow y monitoreo NOC en tiempo real.',
      routePrefixes: ['/home', '/principal'],
      quickRoute: '/home',
      quickRouteLabel: 'Ir al Inicio',
      keywords: ['sandra', 'inicio', 'plataforma', 'arquitectura', 'consola', 'ayuda'],
      points: [
        {
          label: 'Orquestación Unificada',
          desc: 'Conecta bases de datos (MySQL, Postgres, Oracle, SQL Server, MongoDB, AS400) y las expone como APIs seguras sin código repetitivo.',
          tone: 'info',
        },
        {
          label: 'Seguridad Zero-Trust L7',
          desc: 'Aplica JWT, control de acceso por Roles/Perfiles (RBAC), auditoría forense y reglas WAF en cada petición.',
          tone: 'violet',
        },
        {
          label: 'Observabilidad en Vivo',
          desc: 'Supervisa más de 60 canales IBS AS400, procesos del servidor, trazas y alertas sonoras desde un único panel.',
          tone: 'green',
        },
      ],
      actionTip:
        'Puedes abrir esta guía desde cualquier pantalla haciendo clic en «Guía» en la barra superior o en el botón «?» de cada encabezado; se abrirá automáticamente en el módulo donde estés.',
    },
    {
      id: 'networks',
      category: 'Infraestructura',
      shortTitle: 'Redes y Conexiones',
      icon: 'server',
      badge: 'REDES · TCP / NMAP',
      title: 'Redes: Servidores, Conexiones BD y Diagnóstico TCP',
      summary:
        'Administra los servidores de comunicación y las cadenas de conexión hacia motores de bases de datos o hosts corporativos, con diagnóstico de puertos en vivo.',
      routePrefixes: ['/networks/connections', '/networks/communications', '/networks'],
      quickRoute: '/networks/connections',
      quickRouteLabel: 'Abrir Conexiones',
      keywords: ['redes', 'conexiones', 'servidores', 'comunicaciones', 'nmap', 'tcp', 'mysql', 'postgres', 'oracle', 'mongo', 'as400', 'puerto'],
      points: [
        {
          label: 'Conexiones (/networks/connections)',
          desc: 'Registra drivers (MySQL 3306, PostgreSQL 5432, SQL Server 1433, Oracle 1521, MongoDB 27017, AS400) con credenciales cifradas.',
          tone: 'info',
        },
        {
          label: 'Diagnóstico TCP & TLS Integrado',
          desc: 'Evalúa directamente el puerto del driver seleccionado, verifica conectividad L4, latencia y score de seguridad sin salir de la consola.',
          tone: 'green',
        },
        {
          label: 'Servidores (/networks/communications)',
          desc: 'Define nodos de comunicación, endpoints internos/externos y verifica su estado operativo.',
          tone: 'violet',
        },
      ],
      steps: [
        'Selecciona el driver de base de datos y completa Host, Puerto, Base y Credenciales.',
        'Usa el botón de Diagnóstico TCP para validar que el puerto del driver responde antes de crear APIs.',
        'Verifica el Score de Seguridad y guarda la conexión en el entorno correspondiente.',
      ],
      actionTip:
        'Si una API falla por timeout, ejecuta primero el Diagnóstico TCP desde Redes → Conexiones para confirmar si el puerto del motor está abierto.',
    },
    {
      id: 'new-api',
      category: 'Herramientas',
      shortTitle: 'Nueva API y Registro',
      icon: 'code',
      badge: 'API FACTORY · IAPICore',
      title: 'Registrar y Configurar una Nueva API en Sandra',
      summary:
        'El constructor de APIs permite publicar consultas SQL/NoSQL, procedimientos almacenados o conectores externos como servicios REST/HTTPS listos para consumir en segundos.',
      routePrefixes: ['/tools/applications/register-api', '/tools/applications/update-api'],
      quickRoute: '/tools/applications',
      quickRouteLabel: 'Ir a Aplicaciones API',
      keywords: ['nueva api', 'registrar api', 'crear api', 'sql', 'nosql', 'consulta', 'puerto', '80', '443', 'driver', 'parametros', 'iapicore', 'cache'],
      points: [
        {
          label: 'Identificador y Tipo de Ejecución',
          desc: 'Define el nombre único de la función (campo «funcion» en IAPICore) y el tipo (por defecto Consulta SQL / NoSQL).',
          tone: 'info',
        },
        {
          label: 'Driver, Entorno y Puertos (80 / 443)',
          desc: 'Asocia la conexión de red previamente creada en Redes, elige el entorno (producción/desarrollo) y los puertos HTTP (80) / HTTPS (443).',
          tone: 'green',
        },
        {
          label: 'Parámetros Dinámicos y Retorno',
          desc: 'Declara placeholders seguros para evitar inyección SQL, configura caché, concurrencia y si la consulta retorna dataset JSON.',
          tone: 'violet',
        },
        {
          label: 'Código de Consumo Automático',
          desc: 'Una vez registrada, en Detalles de API obtienes ejemplos listos para copiar en TypeScript, Go, PHP, Java y Flutter.',
          tone: 'yellow',
        },
      ],
      steps: [
        'Ingresa a Herramientas → APIs y selecciona la aplicación destino.',
        'Haz clic en Nueva API, define el nombre de función y selecciona la conexión (driver).',
        'Escribe la consulta SQL/NoSQL con parámetros seguros, revisa puertos 80/443 y guarda.',
        'Prueba la API en el Laboratorio / Detalles y copia el snippet para tu frontend o app móvil.',
      ],
      actionTip:
        'Usa siempre parámetros enlazados en lugar de concatenar valores en la consulta; Sandra valida y protege cada invocación en capa L7.',
    },
    {
      id: 'tools-apis',
      category: 'Herramientas',
      shortTitle: 'Herramientas y APIs',
      icon: 'tool',
      badge: 'HERRAMIENTAS',
      title: 'Herramientas: Colección de APIs, Funciones y Caché',
      summary:
        'Agrupa todo el ciclo de vida de microservicios, funciones ejecutables, caché en memoria y monitoreo de tráfico de Sandra.',
      routePrefixes: ['/tools/applications', '/tools/functions'],
      quickRoute: '/tools/applications',
      quickRouteLabel: 'Ver Herramientas API',
      keywords: ['herramientas', 'apis', 'coleccion', 'funciones', 'cache', 'detalles', 'codigo fuente', 'laboratorio'],
      points: [
        {
          label: 'Colección de APIs (/tools/applications)',
          desc: 'Lista, filtra por estado activo/inactivo, edita, prueba en laboratorio o inspecciona el código fuente de cada API.',
          tone: 'info',
        },
        {
          label: 'Funciones (/tools/functions)',
          desc: 'Gestiona scripts y herramientas operativas con vista de tarjetas/tabla y previsualización segura (ícono de ojo) sin riesgo de edición accidental.',
          tone: 'green',
        },
        {
          label: 'Caché y Monitor API',
          desc: 'Inspecciona respuestas cacheadas para acelerar consultas frecuentes y vigila tasas de error o latencia por endpoint.',
          tone: 'violet',
        },
      ],
      actionTip:
        'Desde Herramientas → Funciones puedes saltar al Monitor de Tareas y regresar directamente con el botón «← Funciones».',
    },
    {
      id: 'users-security',
      category: 'Seguridad',
      shortTitle: 'Registrar Usuarios',
      icon: 'user-plus',
      badge: 'IDENTIDAD · RBAC',
      title: 'Registrar Usuarios, Roles y Perfiles de Acceso',
      summary:
        'Controla quién accede a la consola y qué módulos o APIs puede ejecutar mediante autenticación local o Directorio Activo (LDAP/AD) y permisos granulares.',
      routePrefixes: ['/security/user', '/security/user-list', '/security/role', '/security/profile'],
      quickRoute: '/security/user-list',
      quickRouteLabel: 'Gestión de Usuarios',
      keywords: ['usuario', 'registrar usuario', 'usuarios', 'clave', 'password', 'rol', 'roles', 'perfil', 'perfiles', 'directorio activo', 'ldap', 'permisos', 'rbac'],
      points: [
        {
          label: 'Alta de Usuario (/security/user)',
          desc: 'Registra nombre, correo, usuario de acceso, tipo de autenticación (Local o Directorio Activo) y fecha de vigencia de cuenta.',
          tone: 'info',
        },
        {
          label: 'Asignación de Rol y Perfil',
          desc: 'Cada usuario hereda sus menús visibles y permisos de operación (lectura, escritura, ejecución) desde su Rol/Perfil asignado.',
          tone: 'green',
        },
        {
          label: 'Principio de Mínimo Privilegio',
          desc: 'Asigna roles operativos específicos (ej. Operador NOC, Desarrollador API, Auditor) en lugar de Administrador total.',
          tone: 'orange',
        },
        {
          label: 'Bloqueo y Vigencia Automática',
          desc: 'Puedes desactivar un usuario inmediatamente o programar su vigencia; la barra superior avisa los días restantes antes del vencimiento.',
          tone: 'red',
        },
      ],
      steps: [
        'Abre Seguridad → Usuarios y pulsa Registrar / Nuevo Usuario.',
        'Completa datos de identidad y elige si autentica por Directorio Activo o clave local cifrada.',
        'Selecciona el Rol y Perfil de menús que determinarán su alcance en la consola.',
        'Guarda y verifica que el usuario figure como Activo en el listado.',
      ],
      actionTip:
        'Antes de crear un usuario nuevo, verifica en Seguridad → Roles que exista un perfil con los permisos exactos para su función.',
    },
    {
      id: 'security-waf',
      category: 'Seguridad',
      shortTitle: 'WAF, Políticas y sandra.ini',
      icon: 'shield',
      badge: 'WAF · POLÍTICAS · INI',
      title: 'Reglas WAF, Políticas por App y Configuración sandra.ini',
      summary:
        'Centraliza la defensa perimetral Layer-7 (WAF, CORS Whitelist, Cartilla CSP), las políticas de sesión/cifrado por aplicación y el CRUD atómico en caliente de sandra.ini.',
      routePrefixes: ['/security/rules'],
      quickRoute: '/security/rules',
      quickRouteLabel: 'Abrir Seguridad y sandra.ini',
      keywords: ['waf', 'reglas', 'seguridad', 'firewall', 'cors', 'csp', 'jwt', 'rate limit', 'ini', 'sandra.ini', 'hot reload', 'config'],
      points: [
        {
          label: 'Monitor Forense y WAF Layer-7',
          desc: 'Inspecciona y bloquea SQLi, XSS y fuerza bruta en caliente, junto con CORS Whitelist y Cartilla CSP.',
          tone: 'red',
        },
        {
          label: 'Políticas por Aplicación (4 Pasos)',
          desc: 'Configura tiempo de sesión, cifrado (SHA256), endpoints de identidad, trazabilidad forense y cauciones.',
          tone: 'violet',
        },
        {
          label: 'CRUD Maestro sandra.ini (Hot-Reload)',
          desc: 'Edita secciones y claves de sandra.ini en lote o individualmente, con enmascarado seguro de secretos (***) y recarga en caliente.',
          tone: 'green',
        },
      ],
      actionTip:
        'Pulsa el botón «?» en el encabezado de /security/rules para abrir ejemplos reales de reglas WAF, CORS, CSP y uso seguro de sandra.ini.',
    },
    {
      id: 'ibs-monitor',
      category: 'Monitoreo NOC',
      shortTitle: 'Monitor NOC IBS',
      icon: 'activity',
      badge: 'NOC · AS400 · LATIDOS',
      title: 'Monitor NOC IBS AS400 y Gráfica Cardíaca Sincronizada',
      summary:
        'Centro de operaciones en tiempo real para supervisar más de 60 canales bancarios IBS/AS400 con semáforo de 4 niveles, iconos bancarios dinámicos, detección de MSGW y gráfica cardíaca sincronizada de 30s.',
      routePrefixes: ['/tools/ibs-monitor'],
      quickRoute: '/tools/ibs-monitor',
      quickRouteLabel: 'Abrir Monitor IBS',
      keywords: ['noc', 'ibs', 'as400', 'semaforo', 'msgw', 'latidos', 'ecg', 'sonido', 'alarma', 'ack', 'circuit breaker', 'iconos'],
      points: [
        {
          label: 'Semáforo 4 Luces (Verde · Amarillo · Naranja · Rojo)',
          desc: 'Distingue SLA OK (Verde), lentitud (Amarillo), bloqueo interno AS400 MSGW (Naranja) y caída TCP/TLS L4 (Rojo).',
          tone: 'orange',
        },
        {
          label: '6 Vistas + Monitor Cardíaco Sincronizado (30s)',
          desc: 'Alterna entre Nodos IP, Dominios, Muro 60+, Latidos (gráfica única de 30s con colores por dominio/servicio), Tabla y Tarjetas.',
          tone: 'green',
        },
        {
          label: 'Iconos Bancarios, Reglas en Caliente y Tonos WAV',
          desc: 'Asocia iconos bancarios automáticamente por dominio/servicio, edita ./rules_ibs en caliente y personaliza temas y alertas WAV.',
          tone: 'info',
        },
      ],
      actionTip:
        'En el Monitor IBS puedes usar ESC para cerrar cualquier modal y el botón «?» en el banner para abrir el glosario técnico NOC.',
    },
    {
      id: 'workflow',
      category: 'Herramientas',
      shortTitle: 'Workflow y Transiciones',
      icon: 'git-branch',
      badge: 'FSM · FLUJOS',
      title: 'Motor de Workflow: Estados y Transiciones',
      summary:
        'Diseña máquinas de estados finitos (FSM) visuales para modelar procesos de negocio, aprobaciones multinivel y reglas de cambio de estado.',
      routePrefixes: ['/tools/workflow'],
      quickRoute: '/tools/workflow',
      quickRouteLabel: 'Abrir Workflow',
      keywords: ['workflow', 'flujo', 'estados', 'transiciones', 'fsm', 'aprobacion', 'diagrama'],
      points: [
        {
          label: 'Estados y Transiciones',
          desc: 'Define cada etapa del proceso y las transiciones válidas entre ellas con condiciones, roles autorizados y acciones automáticas.',
          tone: 'violet',
        },
        {
          label: 'Simulación y Trazabilidad',
          desc: 'Valida rutas completas en el lienzo visual para garantizar que no existan estados huérfanos ni ciclos bloqueantes.',
          tone: 'green',
        },
      ],
      actionTip:
        'Verifica que todo flujo tenga un estado inicial único y al menos un estado final claramente marcado.',
    },
    {
      id: 'applications-git',
      category: 'Aplicaciones',
      shortTitle: 'Aplicaciones, Git y Menús',
      icon: 'layers',
      badge: 'DESPLIEGUE · GIT',
      title: 'Aplicaciones Web, Repositorios Git y Menús',
      summary:
        'Administra despliegues de aplicaciones hospedadas en Sandra (Clonar, Pull, Merge, Historial), el constructor de menús dinámicos y la terminal integrada.',
      routePrefixes: ['/applications'],
      quickRoute: '/applications/list',
      quickRouteLabel: 'Ver Aplicaciones',
      keywords: ['aplicaciones', 'git', 'clonar', 'pull', 'merge', 'menu', 'menus', 'terminal', 'sms', 'conciliacion'],
      points: [
        {
          label: 'Inventario Git (/applications/list)',
          desc: 'Clona, actualiza (Pull), fusiona ramas (Merge) y revisa commits en vivo con telemetría WebSocket.',
          tone: 'info',
        },
        {
          label: 'Constructor de Menús (/applications/menu)',
          desc: 'Configura la estructura de navegación, rutas e íconos que ven los usuarios según su perfil.',
          tone: 'violet',
        },
      ],
      actionTip:
        'Antes de hacer Merge entre ramas, revisa el historial de commits desde el ícono de terminal de la aplicación.',
    },
    {
      id: 'tasks-vault-audit',
      category: 'Operación',
      shortTitle: 'Tareas, Bóveda y Auditoría',
      icon: 'database',
      badge: 'PROCESOS · AUDITORÍA',
      title: 'Monitor de Tareas, Bóveda y Bitácora Forense',
      summary:
        'Supervisa procesos activos del servidor, tareas programadas (Crontab), autorizaciones en bóveda y la bitácora completa de trazas y eventos.',
      routePrefixes: ['/task', '/boveda', '/investigation', '/soporte', '/options'],
      quickRoute: '/task/task-monitor',
      quickRouteLabel: 'Monitor de Tareas',
      keywords: ['tareas', 'procesos', 'task', 'boveda', 'crontab', 'reportes', 'auditoria', 'logs', 'bitacora', 'traza', 'soporte'],
      points: [
        {
          label: 'Monitor de Tareas (/task/task-monitor)',
          desc: 'Visualiza procesos del sistema en ejecución, consumo y el historial de ejecuciones de herramientas Sandra.',
          tone: 'green',
        },
        {
          label: 'Bóveda y Crontab (/boveda/*)',
          desc: 'Gestiona autorizaciones sensibles, reportes y tareas automatizadas programadas.',
          tone: 'yellow',
        },
        {
          label: 'Investigación y Logs (/investigation/*)',
          desc: 'Consulta trazas, eventos de seguridad, sensores y bitácoras para auditoría ISO 27001.',
          tone: 'info',
        },
      ],
      actionTip:
        'Usa la bitácora de Investigación para correlacionar incidentes reportados por usuarios con la hora exacta en servidor.',
    },
  ];

  public readonly moduleGuides: Record<string, SandraModuleGuide> = SANDRA_MODULE_GUIDES;

  private readonly _initialState: SandraGuideState = {
    isOpen: false,
    mode: 'global',
    moduleId: null,
    activeTopicId: 'overview',
    currentRouteTopicId: 'overview',
  };

  private _state$ = new BehaviorSubject<SandraGuideState>(this._initialState);
  public readonly state$ = this._state$.asObservable();
  public readonly state = signal<SandraGuideState>(this._initialState);

  constructor(private router: Router, private ngZone: NgZone) {}

  public hasModuleGuide(moduleId: string): boolean {
    return !!this.moduleGuides[moduleId];
  }

  public getModuleGuide(moduleId: string | null): SandraModuleGuide | null {
    if (!moduleId) return null;
    return this.moduleGuides[moduleId] || null;
  }

  public resolveTopicForUrl(url: string): string {
    const clean = (url || '/').split('?')[0].toLowerCase();
    let bestId = 'overview';
    let bestLen = 0;

    for (const topic of this.topics) {
      for (const prefix of topic.routePrefixes) {
        const p = prefix.toLowerCase();
        if (clean.startsWith(p) && p.length > bestLen) {
          bestId = topic.id;
          bestLen = p.length;
        }
      }
    }
    return bestId;
  }

  private emitState(next: SandraGuideState): void {
    this.ngZone.run(() => {
      this.state.set(next);
      this._state$.next(next);
    });
  }

  private prepareOpen(): void {
    try {
      (document.activeElement as HTMLElement)?.blur();
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
    } catch {}
  }

  /** Abre la Guía Global genérica y descriptiva de toda la plataforma */
  public open(topicId?: string): void {
    this.openGlobal(topicId);
  }

  public openGlobal(topicId?: string): void {
    this.prepareOpen();
    const detected = this.resolveTopicForUrl(this.router?.url || '/');
    const target = topicId && this.topics.some((t) => t.id === topicId) ? topicId : detected;
    this.emitState({
      isOpen: true,
      mode: 'global',
      moduleId: null,
      activeTopicId: target,
      currentRouteTopicId: detected,
    });
  }

  /** Abre la Guía Interactiva detallada de un módulo específico (con sus campos y conceptos) */
  public openModule(moduleId?: string, subTopicId?: string): void {
    this.prepareOpen();
    const detected = this.resolveTopicForUrl(this.router?.url || '/');
    const targetMod = moduleId || detected;
    const modGuide = this.moduleGuides[targetMod];

    if (!modGuide) {
      this.openGlobal(detected);
      return;
    }

    const validSub =
      subTopicId && modGuide.topics.some((t: SandraModuleSubTopic) => t.id === subTopicId)
        ? subTopicId
        : modGuide.topics[0].id;

    this.emitState({
      isOpen: true,
      mode: 'module',
      moduleId: targetMod,
      activeTopicId: validSub,
      currentRouteTopicId: detected,
    });
  }

  public selectTopic(topicId: string): void {
    const cur = this.state();
    this.emitState({
      ...cur,
      activeTopicId: topicId,
    });
  }

  public close(): void {
    const cur = this.state();
    if (!cur.isOpen) return;
    this.emitState({
      ...cur,
      isOpen: false,
    });
  }

  public navigateToRoute(route: string): void {
    if (!route) return;
    this.close();
    this.router.navigateByUrl(route);
  }
}
