import { GuideTone, SandraGuidePoint } from './sandra-guide.service';

export interface SandraModuleSubTopic {
  id: string;
  shortTitle: string;
  icon: string;
  badge: string;
  title: string;
  summary: string;
  fields?: Array<{ name: string; meaning: string; example?: string }>;
  examples?: Array<{ title: string; code: string; note: string }>;
  points: SandraGuidePoint[];
  actionTip: string;
}

export interface SandraModuleGuide {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  topics: SandraModuleSubTopic[];
}

export const SANDRA_MODULE_GUIDES: Record<string, SandraModuleGuide> = {
  networks: {
    id: 'networks',
    title: 'Guía Interactiva · Redes y Conexiones',
    subtitle: 'Explicación de drivers, puertos, diagnóstico TCP/Nmap y seguridad de enlaces',
    icon: 'server',
    topics: [
      {
        id: 'overview',
        shortTitle: '¿Qué es una Conexión?',
        icon: 'hard-drive',
        badge: 'FUNDAMENTOS',
        title: 'Naturaleza de las Conexiones de Red en Sandra',
        summary:
          'Una Conexión define el puente cifrado entre Sandra Core y un motor de datos (MySQL, PostgreSQL, Oracle, SQL Server, MongoDB o AS400). Todas las APIs reutilizan estas conexiones sin exponer credenciales.',
        fields: [
          { name: 'Nombre / Alias', meaning: 'Identificador lógico que luego seleccionarás como «driver» al registrar una API.', example: 'BD_CORE_PROD' },
          { name: 'Host / IP', meaning: 'Dirección IP interna o FQDN del servidor de base de datos o servicio.', example: '10.10.20.15' },
          { name: 'Entorno', meaning: 'Aísla conexiones de Desarrollo, QA y Producción para evitar cruces accidentales.', example: 'PRODUCCION' },
        ],
        points: [
          { label: 'Credenciales Centralizadas', desc: 'Si cambia la clave de una base de datos, solo la actualizas aquí y todas las APIs asociadas siguen operando.', tone: 'green' },
          { label: 'Pool de Conexiones', desc: 'Sandra reutiliza sockets activos para reducir la latencia de apertura TCP en cada consulta.', tone: 'info' },
        ],
        actionTip: 'Usa nombres descriptivos que incluyan motor y ambiente (ej. MYSQL_PAGOS_PROD) para identificarlos rápido en el registro de APIs.',
      },
      {
        id: 'drivers',
        shortTitle: 'Drivers Pure-Go y Puertos',
        icon: 'cpu',
        badge: 'MOTORES PURE GO',
        title: 'Drivers Pure-Go Soportados (Sin ODBC), Puertos y DSN (surl)',
        summary:
          'Sandra conecta directamente en Go puro sin dependencias nativas de SO ni ODBC, autocompletando el puerto estándar y permitiendo parámetros extra de DSN mediante el campo «surl».',
        fields: [
          { name: 'PostgreSQL / MySQL', meaning: 'Motores SQL relacionales estándar (lib/pq · go-sql-driver).', example: '5432 / 3306' },
          { name: 'SQL Server (go-mssqldb)', meaning: 'Pure Go sin unixODBC. Soporta surl como encrypt=true.', example: 'Puerto 1433' },
          { name: 'Oracle 10g–23ai (go-ora/v2)', meaning: 'Pure Go sin Instant Client. Usa Service Name en Base de Datos y SID=ORCL en surl.', example: 'Puerto 1521' },
          { name: 'SAP Sybase ASE (TDS 5.0)', meaning: 'Pure Go sin FreeTDS/ODBC (thda/tds). Soporta charset=utf8 en surl.', example: 'Puerto 5000' },
          { name: 'MongoDB / RethinkDB', meaning: 'Motores NoSQL y tiempo real (mongo-driver / gorethink).', example: '27017 / 28015' },
        ],
        points: [
          { label: 'Probar Ping vs Establecer Pool', desc: '«Probar Ping» (/evaluarconexion) mide latencia con PingContext sin dejar fugas de pools; «Establecer Pool» (/establecerconexion) activa la conexión dinámica en memoria.', tone: 'green' },
          { label: 'Parámetros Extra DSN (surl)', desc: 'Permite pasar query strings adicionales (ej. SID=ORCL&ssl=enable o encrypt=true) que Sandra fusiona en BuildDSN.', tone: 'info' },
        ],
        actionTip: 'Al elegir un driver nuevo, Sandra autocompleta su puerto estándar; usa «Probar Ping» para validar latencia en ms antes de guardar.',
      },
      {
        id: 'diagnostico',
        shortTitle: 'Diagnóstico TCP / Nmap',
        icon: 'activity',
        badge: 'DIAGNÓSTICO L4',
        title: 'Cómo usar el Diagnóstico de Conexión TCP y Seguridad',
        summary:
          'Permite comprobar en caliente si el puerto del motor responde a nivel de red (L4), medir latencia real y evaluar el nivel de exposición del servicio.',
        points: [
          { label: 'Puerto Abierto (OPEN)', desc: 'El handshake TCP se completó correctamente; si la API aún falla, el problema es de credenciales o consulta SQL.', tone: 'green' },
          { label: 'Timeout / Filtrado', desc: 'Un firewall intermedio o lista de acceso (ACL) está descartando paquetes hacia el servidor destino.', tone: 'orange' },
          { label: 'Rechazado (REFUSED)', desc: 'El host responde pero el servicio de base de datos está detenido o escuchando en otro puerto.', tone: 'red' },
        ],
        actionTip: 'Ejecuta el diagnóstico siempre después de crear o modificar una conexión antes de pasar a registrar APIs.',
      },
      {
        id: 'tls',
        shortTitle: 'Seguridad TLS y Score',
        icon: 'shield',
        badge: 'SEGURIDAD',
        title: 'Score de Seguridad, TLS y Buenas Prácticas',
        summary:
          'El evaluador analiza si el enlace utiliza cifrado en tránsito, exposición de puertos y certificados válidos.',
        points: [
          { label: 'Cifrado en Tránsito (TLS/SSL)', desc: 'Protege credenciales y datos bancarios frente a inspección en la red interna.', tone: 'violet' },
          { label: 'Mínimo Privilegio en BD', desc: 'Nunca conectes APIs de consulta con usuarios «root» o «sa»; usa cuentas de solo lectura cuando aplique.', tone: 'red' },
        ],
        actionTip: 'Mantén un Score de Seguridad alto habilitando TLS y restringiendo las IPs autorizadas en el servidor destino.',
      },
    ],
  },

  'new-api': {
    id: 'new-api',
    title: 'Guía Interactiva · Nueva API (IAPICore)',
    subtitle: 'Detalle de cada campo al registrar y publicar consultas SQL / NoSQL en Sandra',
    icon: 'code',
    topics: [
      {
        id: 'identity',
        shortTitle: 'Identidad y Función',
        icon: 'tag',
        badge: 'IAPICore',
        title: 'Identificador «funcion» y Naturaleza del Endpoint',
        summary:
          'Cada API registrada se invoca mediante el contrato estándar IAPICore usando el campo «funcion». Debe ser único dentro de su aplicación y descriptivo de la operación.',
        fields: [
          { name: 'Nombre / Función', meaning: 'Clave exacta que enviarán los clientes (Angular, Flutter, Go, PHP, Java).', example: 'CE_ConsultarSaldos' },
          { name: 'Descripción', meaning: 'Documenta el propósito de negocio para otros desarrolladores y auditoría.', example: 'Consulta saldos disponibles por cuenta' },
          { name: 'Tipo de Ejecución', meaning: 'Por defecto «CONSULTA SQL / NOSQL» para consultas y procedimientos.', example: 'CONSULTA SQL / NOSQL' },
        ],
        points: [
          { label: 'Convención de Nombres', desc: 'Usa prefijos por módulo (ej. CLI_, PAG_, IBS_) sin espacios ni caracteres especiales.', tone: 'info' },
          { label: 'Versionado Limpio', desc: 'Si necesitas un cambio incompatible en la respuesta, crea una nueva función (ej. _V2) sin romper clientes activos.', tone: 'green' },
        ],
        actionTip: 'El nombre que definas aquí será el mismo que aparecerá en los ejemplos de consumo automático en Detalles de API.',
      },
      {
        id: 'driver-ports',
        shortTitle: 'Driver y Puertos 80/443',
        icon: 'globe',
        badge: 'CONECTIVIDAD',
        title: 'Driver de Conexión, Entorno y Puertos HTTP/HTTPS',
        summary:
          'Conecta la API a una base de datos configurada en Redes y define por qué puertos de entrada Sandra aceptará las solicitudes.',
        fields: [
          { name: 'Driver / Conexión', meaning: 'Referencia a la conexión de base de datos creada en Redes → Conexiones.', example: 'BD_CORE_PROD' },
          { name: 'Puerto HTTP (80)', meaning: 'Habilitado por defecto para tráfico interno o detrás de balanceador.', example: '80 (HTTP)' },
          { name: 'Puerto HTTPS (443)', meaning: 'Canal cifrado TLS obligatorio para exposición externa o producción.', example: '443 (HTTPS)' },
        ],
        points: [
          { label: 'Separación de Entornos', desc: 'Valida siempre en qué entorno estás publicando antes de activar una consulta de escritura (INSERT/UPDATE).', tone: 'yellow' },
          { label: 'Cero Credenciales en Código', desc: 'La API solo guarda el alias del driver; nunca almacena contraseñas dentro de la definición de la API.', tone: 'green' },
        ],
        actionTip: 'Deja configurados los puertos 80 y 443 por defecto salvo que la política de tu intranet exija un puerto dedicado.',
      },
      {
        id: 'params',
        shortTitle: 'Parámetros y SQL Seguro',
        icon: 'lock',
        badge: 'SEGURIDAD SQLi',
        title: 'Parámetros Dinámicos y Prevención de Inyección SQL',
        summary:
          'Los parámetros permiten recibir valores desde el cliente de forma tipada y segura sin concatenar texto crudo en la sentencia.',
        fields: [
          { name: 'parametros', meaning: 'Lista de nombres/posiciones esperadas por la consulta o procedimiento.', example: 'cedula,fecha_ini' },
          { name: 'valores', meaning: 'Valores enviados en tiempo de ejecución en el mismo orden declarado.', example: 'V12345678,2026-01-01' },
          { name: 'retorna', meaning: 'Indica si Sandra debe serializar y devolver el conjunto de resultados en JSON.', example: 'true' },
        ],
        points: [
          { label: 'Protección contra SQL Injection', desc: 'Sandra sanitiza y vincula los valores en capa L7 antes de pasarlos al motor SQL/NoSQL.', tone: 'red' },
          { label: 'Consultas con Límite', desc: 'En listados grandes usa paginación o TOP/LIMIT para proteger memoria y mantener latencias bajas.', tone: 'orange' },
        ],
        actionTip: 'Después de guardar, abre Detalles de API → Código Fuente para verificar el payload exacto de IAPICore en 5 lenguajes.',
      },
      {
        id: 'cache',
        shortTitle: 'Caché y Concurrencia',
        icon: 'zap',
        badge: 'RENDIMIENTO',
        title: 'Optimización con Caché en Memoria y Concurrencia',
        summary:
          'Ajusta el comportamiento de alto rendimiento para endpoints muy consultados (catálogos, tasas, configuraciones).',
        points: [
          { label: 'Caché Inteligente', desc: 'Actívala en consultas de lectura repetitiva que no cambian segundo a segundo; reduce la carga al motor BD hasta un 90%.', tone: 'green' },
          { label: 'No Cachear Transacciones', desc: 'Mantén el caché desactivado en saldos en vivo, pagos o operaciones de escritura.', tone: 'red' },
        ],
        actionTip: 'Puedes inspeccionar y purgar claves en caché desde Herramientas → Caché API.',
      },
    ],
  },

  'tools-apis': {
    id: 'tools-apis',
    title: 'Guía Interactiva · Colección de APIs y Funciones',
    subtitle: 'Operación diaria de APIs publicadas, código fuente multi-lenguaje y funciones',
    icon: 'tool',
    topics: [
      {
        id: 'collection',
        shortTitle: 'Colección y Estados',
        icon: 'layers',
        badge: 'INVENTARIO API',
        title: 'Cómo gestionar la Colección de APIs',
        summary:
          'Visualiza, filtra y controla todas las APIs de una aplicación con diferenciación visual entre endpoints activos e inactivos.',
        points: [
          { label: 'Activas vs Inactivas', desc: 'Las filas atenuadas indican APIs deshabilitadas que rechazan tráfico entrante sin perder su definición.', tone: 'info' },
          { label: 'Acciones Directas', desc: 'Usa los íconos de Editar, Laboratorio y Copiar nombre para agilizar el trabajo diario.', tone: 'green' },
        ],
        actionTip: 'Despliega la flecha de cualquier fila para revisar rápidamente driver, tipo y parámetros sin salir del listado.',
      },
      {
        id: 'snippets',
        shortTitle: 'Código Fuente (5 Lenguajes)',
        icon: 'code',
        badge: 'CONSUMO',
        title: 'Visor de Código Fuente y Ejemplos Multi-Lenguaje',
        summary:
          'En Detalles de API dispones del visor oscuro de Código Fuente y ejemplos listos para copiar en TypeScript, PHP, Java, Go y Flutter.',
        points: [
          { label: 'Integración Inmediata', desc: 'Cada ejemplo incluye la estructura IAPICore con la función y cabeceras listas para tu cliente.', tone: 'violet' },
          { label: 'Solo Lectura Segura', desc: 'El visor oscuro permite auditar la sentencia SQL/NoSQL con numeración de líneas sin riesgo de alterarla.', tone: 'green' },
        ],
        actionTip: 'Comparte el snippet generado directamente con los equipos móviles o backend para evitar errores de tipeo en el contrato.',
      },
      {
        id: 'functions',
        shortTitle: 'Funciones y Vista Previa',
        icon: 'eye',
        badge: 'HERRAMIENTAS',
        title: 'Funciones Ejecutables y Previsualización Segura',
        summary:
          'Centraliza scripts y herramientas de soporte del servidor con vista de tarjetas o listado.',
        points: [
          { label: 'Ícono de Ojo (Solo Lectura)', desc: 'Inspecciona el contenido completo de una función en modal seguro antes de ejecutarla.', tone: 'info' },
          { label: 'Enlace con Monitor de Tareas', desc: 'Al abrir el monitor de procesos puedes regresar al instante con el botón «← Funciones».', tone: 'green' },
        ],
        actionTip: 'Previsualiza siempre una función desconocida con el ícono de ojo antes de disparar su ejecución.',
      },
    ],
  },

  workflow: {
    id: 'workflow',
    title: 'Guía Interactiva · Motor de Workflow (FSM)',
    subtitle: 'Estados, transiciones, roles autorizados y diseño visual de flujos de negocio',
    icon: 'git-branch',
    topics: [
      {
        id: 'fsm',
        shortTitle: '¿Qué es un Workflow?',
        icon: 'git-branch',
        badge: 'MÁQUINA DE ESTADOS',
        title: 'Naturaleza del Motor de Workflow (FSM)',
        summary:
          'Un Workflow modela el ciclo de vida completo de un trámite o solicitud mediante Estados finitos y Transiciones controladas que impiden saltos indebidos.',
        points: [
          { label: 'Control Determinístico', desc: 'Un documento nunca puede pasar a «Aprobado» sin atravesar las transiciones válidas configuradas.', tone: 'violet' },
          { label: 'Trazabilidad Completa', desc: 'Cada cambio de estado registra usuario, fecha, observación y estado anterior/siguiente.', tone: 'green' },
        ],
        actionTip: 'Diseña primero los estados principales en papel (ej. Borrador → Revisión → Aprobado/Rechazado) antes de agregar transiciones.',
      },
      {
        id: 'states',
        shortTitle: 'Estados del Flujo',
        icon: 'circle',
        badge: 'NODOS',
        title: 'Tipos de Estados: Inicial, Intermedio y Final',
        summary:
          'Cada nodo del diagrama representa una etapa donde permanece el registro esperando acción humana o automática.',
        fields: [
          { name: 'Estado Inicial', meaning: 'Punto único de entrada al crear una nueva instancia del flujo.', example: 'BORRADOR' },
          { name: 'Estados Intermedios', meaning: 'Etapas de revisión, validación o espera de firma.', example: 'EN_REVISION' },
          { name: 'Estados Finales', meaning: 'Cierre definitivo del ciclo (sin transiciones de salida).', example: 'APROBADO / RECHAZADO' },
        ],
        points: [
          { label: 'Sin Estados Huérfanos', desc: 'Verifica que todo estado intermedio tenga al menos una entrada y una salida válida.', tone: 'yellow' },
        ],
        actionTip: 'Usa nombres cortos y claros en mayúsculas para los códigos de estado.',
      },
      {
        id: 'transitions',
        shortTitle: 'Transiciones y Reglas',
        icon: 'arrow-right',
        badge: 'TRANSICIONES',
        title: 'Cómo configurar Transiciones entre Estados',
        summary:
          'Las Transiciones son las flechas que conectan un estado origen con un estado destino y definen quién puede ejecutarlas y bajo qué condiciones.',
        fields: [
          { name: 'Origen → Destino', meaning: 'Define la dirección exacta del cambio de estado.', example: 'EN_REVISION → APROBADO' },
          { name: 'Rol Autorizado', meaning: 'Restringe qué perfil puede disparar esta transición.', example: 'SUPERVISOR_OPS' },
          { name: 'Acción / Webhook', meaning: 'API o notificación que Sandra ejecuta automáticamente al transicionar.', example: 'NotificarCorreo' },
        ],
        points: [
          { label: 'Transiciones de Retorno', desc: 'Agrega una transición de devolución (ej. En Revisión → Corrección) para subsanar errores sin anular el trámite.', tone: 'info' },
        ],
        actionTip: 'Usa el lienzo visual para confirmar que todas las ramas de rechazo y corrección están correctamente conectadas.',
      },
    ],
  },

  'users-security': {
    id: 'users-security',
    title: 'Guía Interactiva · Registrar Usuarios y RBAC',
    subtitle: 'Alta de usuarios, Directorio Activo vs Local, Roles, Perfiles y Vigencia',
    icon: 'user-plus',
    topics: [
      {
        id: 'identity',
        shortTitle: 'Datos de Identidad',
        icon: 'user',
        badge: 'ALTA DE USUARIO',
        title: 'Campos Clave al Registrar un Usuario',
        summary:
          'Define la identidad única del operador o consumidor dentro de Sandra Core para trazabilidad en bitácoras y control de acceso.',
        fields: [
          { name: 'Usuario / Login', meaning: 'Identificador único de inicio de sesión (sin espacios).', example: 'jperez' },
          { name: 'Nombre y Correo', meaning: 'Usados para auditoría, alertas y recuperación segura.', example: 'juan.perez@banco.com' },
          { name: 'Estado (Activo/Inactivo)', meaning: 'Permite suspender acceso de inmediato sin borrar historial forense.', example: 'Activo' },
        ],
        points: [
          { label: 'No Borrar Usuarios Históricos', desc: 'Cuando una persona egresa o cambia de área, desactiva su cuenta para conservar la auditoría ISO 27001.', tone: 'orange' },
        ],
        actionTip: 'Verifica que el login coincida exactamente con el usuario corporativo si utilizará Directorio Activo.',
      },
      {
        id: 'auth-mode',
        shortTitle: 'Local vs Directorio Activo',
        icon: 'key',
        badge: 'AUTENTICACIÓN',
        title: 'Autenticación Local Cifrada vs Directorio Activo (AD/LDAP)',
        summary:
          'Sandra soporta usuarios validados contra el Directorio Activo corporativo o credenciales locales protegidas con hash fuerte.',
        points: [
          { label: 'Directorio Activo (Recomendado)', desc: 'Centraliza políticas de contraseña y bloqueo corporativo; el usuario entra con su clave de red.', tone: 'green' },
          { label: 'Usuario Local', desc: 'Ideal para cuentas de servicio o contingencia; exige contraseña robusta y cambio periódico.', tone: 'info' },
        ],
        actionTip: 'Para operadores humanos internos prioriza siempre Directorio Activo para simplificar bajas de personal.',
      },
      {
        id: 'rbac',
        shortTitle: 'Roles y Perfiles (RBAC)',
        icon: 'shield',
        badge: 'PERMISOS',
        title: 'Cómo funcionan Roles, Perfiles y Menús Asignados',
        summary:
          'El modelo RBAC separa la identidad del usuario de sus privilegios: el Perfil define los menús visibles y el Rol controla las acciones permitidas.',
        points: [
          { label: 'Principio de Mínimo Privilegio', desc: 'Otorga solo los módulos necesarios (ej. Operador NOC solo ve Monitor IBS y Tareas).', tone: 'violet' },
          { label: 'Segregación de Funciones', desc: 'Evita que el mismo perfil que crea usuarios sea quien aprueba cambios críticos en producción.', tone: 'red' },
        ],
        actionTip: 'Si un usuario reporta que no ve un menú, revisa primero el Perfil asignado y su estructura en Aplicaciones → Menús.',
      },
      {
        id: 'vigencia',
        shortTitle: 'Vigencia y Seguridad',
        icon: 'clock',
        badge: 'GOBERNANZA',
        title: 'Vigencia de Cuenta, Inactividad y Doble Factor',
        summary:
          'Controla la caducidad automática de accesos temporales y la protección de sesiones abiertas.',
        points: [
          { label: 'Indicador de Vigencia', desc: 'La barra superior muestra los días restantes antes de expirar la credencial o firma digital.', tone: 'yellow' },
          { label: 'Cierre por Inactividad', desc: 'La consola bloquea automáticamente sesiones inactivas para proteger terminales compartidos.', tone: 'green' },
        ],
        actionTip: 'Para consultores o accesos temporales establece siempre una fecha de vigencia acotada.',
      },
      {
        id: 'dominio',
        shortTitle: 'Dominio y Alcance del Token',
        icon: 'globe',
        badge: 'DOMINIO',
        title: 'El Dominio limita el token a un conjunto de aplicaciones y contextos',
        summary:
          'El Dominio define a qué aplicaciones puede llegar el token del usuario, con qué alcance (lectura, escritura o delegado) y en qué contexto. Todo lo que quede fuera (menús, APIs, logs, bitácoras, sensores) se oculta o se rechaza.',
        fields: [
          { name: 'Modo', meaning: 'SIN DOMINIO (null: token sin restricción de dominio) o DOMINIO EXTENDIDO (token limitado a las aplicaciones listadas; se guarda como FEDERADO). Funciona con cualquier tipo de acceso.', example: 'DOMINIO EXTENDIDO' },
          { name: 'Aplicación (id)', meaning: 'Sistema autorizado, tomado del catálogo de aplicaciones. El token solo ve menús y contenido de estas aplicaciones.', example: 'sandra.app.ibs' },
          { name: 'Alcance (acceso)', meaning: 'SOLO_LECTURA consulta; LECTURA_ESCRITURA consulta y crea/modifica; DELEGADO actúa en nombre de otro dentro del contexto.', example: 'LECTURA_ESCRITURA' },
          { name: 'Contexto', meaning: 'Etiquetas que acotan el uso dentro de la aplicación. Puede marcar varios (se guardan separados por coma) o crear uno propio.', example: 'AUDITORIA, GESTION_API, BITACORA' },
        ],
        points: [
          { label: 'APIs acotadas', desc: 'Solo puede ver y crear las APIs asociadas a las aplicaciones de su dominio; las demás no aparecen ni responden.', tone: 'violet' },
          { label: 'Logs, bitácoras y sensores', desc: 'La consulta de trazas, bitácoras y sensores se filtra a las aplicaciones y contexto autorizados (p. ej. AUDITORIA solo lee, no edita).', tone: 'green' },
          { label: 'Menús y contenido', desc: 'Los menús del Perfil se intersectan con el dominio: un menú de una aplicación fuera del dominio no se muestra.', tone: 'info' },
          { label: 'Sin dominio = null', desc: 'Si no se define dominio se guarda null (campo omitido) y el token no se restringe por este mecanismo.', tone: 'orange' },
        ],
        actionTip: 'Aplica mínimo privilegio: empieza con SOLO_LECTURA y eleva a LECTURA_ESCRITURA solo donde sea necesario. DOMINIO EXTENDIDO exige al menos una aplicación.',
      },
    ],
  },

  'security-waf': {
    id: 'security-waf',
    title: 'Guía Interactiva · Reglas WAF, Políticas y sandra.ini',
    subtitle: 'Monitor forense WAF en caliente, CORS/CSP, Políticas por Aplicación y CRUD atómico de sandra.ini',
    icon: 'shield',
    topics: [
      {
        id: 'waf-rules',
        shortTitle: 'Reglas WAF (Ejemplos)',
        icon: 'shield',
        badge: 'WAF LAYER-7 EN CALIENTE',
        title: 'Cómo Diseñar y Aplicar Reglas WAF sin Falsos Positivos',
        summary:
          'El WAF Layer-7 de Sandra evalúa cada solicitud HTTP/HTTPS en memoria antes de que llegue a los motores SQL, NoSQL o AS400. Permite bloquear inyecciones, escáneres y abusos en caliente sin reiniciar el servidor.',
        fields: [
          { name: 'Patrón / Firma (Regex)', meaning: 'Expresión evaluada contra URL, headers o payload JSON.', example: '(?i)(union\\s+select|or\\s+1=1|--)' },
          { name: 'Acción (BLOCK / LOG)', meaning: '«LOG» audita sin interrumpir tráfico; «BLOCK» responde HTTP 403 y registra incidente forense.', example: 'LOG → validar → BLOCK' },
          { name: 'Severidad / Prioridad', meaning: 'Define el orden de evaluación y el nivel de alerta en la bitácora de seguridad.', example: 'CRÍTICA / ALTA' },
        ],
        examples: [
          {
            title: 'Ejemplo 1 · Bloqueo de Inyección SQL (SQLi) en Parámetros',
            code: 'Regla: WAF_SQLI_STRICT | Alcance: body,query | Patrón: (?i)(\\bunion\\b.+\\bselect\\b|;\\s*drop\\s+table|\'\\s*or\\s*\'1\'=\'1) | Acción: BLOCK (403)',
            note: 'Detiene intentos de extracción de tablas o bypass de login antes de tocar el driver de base de datos.',
          },
          {
            title: 'Ejemplo 2 · Protección contra XSS y Scripts Embebidos',
            code: 'Regla: WAF_XSS_GUARD | Alcance: body,headers | Patrón: (?i)(<script\\b|javascript:|onerror\\s*=|onload\\s*=) | Acción: BLOCK (403)',
            note: 'Impide que formularios o APIs almacenen código JavaScript malicioso.',
          },
          {
            title: 'Ejemplo 3 · Control de Tasa (Rate Limit) en Login',
            code: 'Regla: WAF_BRUTEFORCE_LOGIN | Ruta: /v1/api/login | Límite: 10 req / 60s por IP | Acción: THROTTLE / BLOCK (429)',
            note: 'Mitiga ataques de fuerza bruta y relleno de credenciales sin afectar usuarios legítimos.',
          },
        ],
        points: [
          { label: 'Proceso Recomendado: Auditar antes de Bloquear', desc: 'Activa toda regla nueva primero en modo LOG/Monitoreo durante 24h, revisa el Explorador Forense para descartar falsos positivos y luego pásala a BLOCK.', tone: 'green' },
          { label: 'Recarga Atómica en Caliente', desc: 'Los cambios se aplican inmediatamente sobre el perímetro Layer-7 sin cortar sesiones activas.', tone: 'info' },
        ],
        actionTip: 'Nunca actives expresiones regulares demasiado amplias (como bloquear la palabra «select» sola) porque pueden frenar textos normales de usuarios.',
      },
      {
        id: 'cors-csp',
        shortTitle: 'CORS Whitelist y CSP',
        icon: 'globe',
        badge: 'PERÍMETRO WEB',
        title: 'Políticas CORS Whitelist y Cartilla CSP (Content Security Policy)',
        summary:
          'CORS controla qué dominios web tienen permiso para invocar tus APIs desde un navegador, mientras CSP restringe qué scripts, estilos y conexiones puede ejecutar el frontend.',
        fields: [
          { name: 'CORS Whitelist', meaning: 'Lista exacta de orígenes HTTPS autorizados (protocolo + dominio + puerto).', example: 'https://consola.banco.com' },
          { name: 'Cartilla CSP', meaning: 'Directivas de navegador que bloquean scripts externos no autorizados (defensa XSS).', example: "default-src 'self'; frame-ancestors 'none'" },
        ],
        examples: [
          {
            title: 'Ejemplo · CORS Whitelist Bancario (Evitar comodín *)',
            code: 'Allowed-Origins: https://banca.midominio.com, https://admin.midominio.com | Methods: GET,POST,PUT | Credentials: true',
            note: 'Nunca uses «*» en producción junto con credenciales/JWT; declara explícitamente cada origen permitido.',
          },
          {
            title: 'Ejemplo · Cartilla CSP Endurecida para Producción',
            code: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://api.midominio.com; frame-ancestors 'none'",
            note: 'Bloquea clickjacking (frame-ancestors none) y evita la carga de scripts desde CDNs externos no confiables.',
          },
        ],
        points: [
          { label: 'Cero CDNs Externos en Intranet', desc: 'Con CSP estricto, todo recurso (CSS, iconos, fuentes) se sirve desde el propio servidor Sandra.', tone: 'violet' },
          { label: 'Separación por Ambiente', desc: 'Mantén localhost únicamente en entornos de desarrollo; elimínalo siempre de la whitelist productiva.', tone: 'orange' },
        ],
        actionTip: 'Si un frontend reporta error de CORS en consola del navegador, verifica que el protocolo (https://) y puerto coincidan exactamente en la Whitelist.',
      },
      {
        id: 'app-policies',
        shortTitle: 'Políticas por Aplicación',
        icon: 'sliders',
        badge: 'PASOS 1 AL 4',
        title: 'Centro de Políticas por Aplicación (Sesión, Cifrado y Endpoints)',
        summary:
          'Permite personalizar la postura de seguridad de cada aplicación registrada en Sandra mediante el asistente de 4 pasos.',
        fields: [
          { name: 'Tiempo de Sesión', meaning: 'Duración máxima del token JWT antes de exigir renovación o re-autenticación.', example: '300 segundos / 15 minutos' },
          { name: 'Encriptamiento', meaning: 'Algoritmo de hash/firma para credenciales y tokens (prioriza SHA256 sobre MD5 legado).', example: 'SHA256 (Recomendado)' },
          { name: 'Endpoints de Identidad', meaning: 'Rutas de Login, Oficinas, Estados y Directorio Activo asociadas a la app.', example: '/v1/api/ad/auth' },
          { name: 'Nivel de Traza Forense', meaning: 'BAJA (solo errores), MEDIA (operaciones clave), ALTA (auditoría completa de payloads).', example: 'MEDIA / ALTA' },
        ],
        points: [
          { label: 'Migrar fuera de MD5', desc: 'Usa MD5 únicamente para compatibilidad temporal con sistemas heredados; toda app nueva debe usar SHA256 o superior.', tone: 'red' },
          { label: 'Cauciones, Auditor y Director', desc: 'Los datos institucionales y membretes del Paso 4 se incrustan en reportes y actas firmadas con el certificado.', tone: 'info' },
        ],
        actionTip: 'Revisa que el interruptor «Seguridad Activa» esté encendido antes de guardar las políticas de una aplicación productiva.',
      },
      {
        id: 'forensic-flow',
        shortTitle: 'Proceso Forense (SOC)',
        icon: 'activity',
        badge: 'MEJORES PRÁCTICAS',
        title: 'Flujo Recomendado ante Alertas en el Explorador Forense',
        summary:
          'Sigue un protocolo ordenado cada vez que el Monitor Forense detecte tráfico anómalo o bloqueos repetitivos.',
        points: [
          { label: '1. Identificar Origen y Patrón', desc: 'Revisa IP origen, User-Agent, endpoint atacado y la firma WAF disparada en el explorador.', tone: 'info' },
          { label: '2. Clasificar Ataque vs Falso Positivo', desc: 'Si es una app interna legítima, afina la excepción por ruta exacta; nunca desactives la regla global.', tone: 'yellow' },
          { label: '3. Contener y Documentar', desc: 'Aplica bloqueo de IP o endurece el Rate Limit y conserva el registro para auditoría ISO 27001.', tone: 'green' },
        ],
        actionTip: 'Combina el Monitor Forense con Investigación → Bitácora para correlacionar un ataque con el usuario o sesión involucrada.',
      },
      {
        id: 'sandra-ini',
        shortTitle: 'Configuración sandra.ini',
        icon: 'file-text',
        badge: 'CRUD ATÓMICO · HOT-RELOAD',
        title: 'Editor Maestro sandra.ini: Hot-Reload, Secretos y Secciones Protegidas',
        summary:
          'Permite consultar, crear y modificar parámetros de sandra.ini de forma atómica (permisos 0640) aplicando cambios en caliente sin reiniciar el servidor Sandra cuando la sección lo soporta.',
        fields: [
          { name: '⚡ Hot-Reload (13 secciones)', meaning: '[globals], [captcha], [log], [database], [uploads], [storage], [ldap], [email], [federation_nodes], [end_point_redirect], [hosts], [assistant] y [nomina] se aplican al instante.', example: 'POST /v1/api/config/ini/reload' },
          { name: '🔄 Requiere Reinicio (6 secciones)', meaning: '[certificate], [paths], [server], [ports], [php] y [suport] se guardan de forma atómica pero requieren reinicio del proceso.', example: '[ports], [server], [paths]' },
          { name: '🔒 Secretos Enmascarados', meaning: 'Claves con secret, pass, password, clave, api_key, access_key, cert_code o token se muestran como «***» y nunca se sobrescriben por error.', example: 'db_password = ***' },
          { name: '🔒 Secciones Protegidas', meaning: '[globals], [ports], [paths], [server], [database] y [log] bloquean el borrado de claves para proteger la estabilidad del servidor.', example: 'Editar en vez de borrar' },
        ],
        examples: [
          {
            title: 'Ejemplo · Activar logs detallados del Monitor IBS en caliente',
            code: 'Sección: [globals] → ibs_log_enabled = true | ibs_log_levels = warn,error → Guardar (PUT /v1/api/config/ini/globals)',
            note: 'El motor actualiza system.SetIBSLogConfig() al instante sin interrumpir tráfico productivo.',
          },
          {
            title: 'Ejemplo · Ajustar tiempo de bloqueo y caché API',
            code: 'Sección: [globals] → tiempo_maximo_token = 3600 | apicore_cache_ttl_min = 10',
            note: 'Se aplica en caliente y deja registro forense con el usuario operador.',
          },
          {
            title: 'Ejemplo · Rotar una clave secreta sin exponer su valor',
            code: 'Sección: [database] o [ldap] → Clic en «Cambiar valor» (modal) → POST /v1/api/config/ini/{seccion}/keys',
            note: 'El backend enmascara automáticamente cualquier clave con pass/secret/token como «***» al leer y solo la reemplaza al escribir explícitamente.',
          },
        ],
        points: [
          { label: 'Guardado en Lote vs Clave Individual', desc: 'Edita varios valores inline y pulsa «Guardar (N)», o usa el modal «Nueva Clave» para añadir comentarios y claves secretas.', tone: 'green' },
          { label: 'Trazabilidad Forense Automática', desc: 'Cada modificación o recarga en caliente queda registrada en la bitácora del sistema con el login del operador.', tone: 'violet' },
        ],
        actionTip: 'Usa los filtros «⚡ Caliente» y «🔄 Reinicio» en el panel izquierdo para saber de inmediato si un cambio requiere ventana de mantenimiento.',
      },
    ],
  },

  'ibs-monitor': {
    id: 'ibs-monitor',
    title: 'Guía Interactiva · Monitor NOC IBS AS400',
    subtitle: 'Semáforo de 4 niveles, detección MSGW, gráfica cardíaca sincronizada 30s y reglas en caliente',
    icon: 'activity',
    topics: [
      {
        id: 'semaphore',
        shortTitle: 'Semáforo 4 Niveles',
        icon: 'alert-circle',
        badge: 'ESTADOS IBS',
        title: 'Cómo interpretar el Semáforo de 4 Luces (L4 / L7 / MSGW)',
        summary:
          'Cada canal bancario AS400 se evalúa en capa de red (L4 TCP/TLS) y aplicación (L7) para distinguir lentitud, retención interna MSGW y caída real.',
        points: [
          { label: 'VERDE · Óptimo (SLA OK)', desc: 'TCP/TLS conecta y la respuesta L7 está dentro del SLA Verde.', tone: 'green' },
          { label: 'AMARILLO · Lento / SLA', desc: 'Responde correctamente pero supera el SLA Verde configurado.', tone: 'yellow' },
          { label: 'NARANJA · Bloqueo MSGW', desc: 'El puerto TCP abre, pero el job AS400 está retenido esperando mensaje (MSGW) o superó Timeout L7.', tone: 'orange' },
          { label: 'ROJO · Caído L4 / CB', desc: 'Puerto cerrado o inalcanzable a nivel TCP/TLS; Circuit Breaker abierto tras fallos consecutivos.', tone: 'red' },
        ],
        actionTip: 'Haz clic en cualquier tarjeta KPI del semáforo para filtrar al instante solo los canales en ese estado.',
      },
      {
        id: 'heartbeat',
        shortTitle: 'Monitor Cardíaco (30s)',
        icon: 'heart',
        badge: 'TIEMPO REAL · 1s',
        title: 'Monitor Cardíaco Global Sincronizado por Color (Ciclo 30s)',
        summary:
          'Superpone todos los canales de dominio globales (o todos los servicios) sobre una única gráfica con reloj maestro de 1 segundo y ciclo completo de 30 segundos.',
        fields: [
          { name: 'Dominios Globales vs Todos', meaning: 'Cambia entre canales agrupados por dominio bancario o el total de servicios individuales.', example: '12 colores distintivos' },
          { name: 'Hora · Ciclo X/30s', meaning: 'Reloj único sincronizado 1s que recorre el 100% del eje X sin saltos ni reinicios anticipados.', example: 'T-29s → AHORA' },
          { name: 'Chips Interactivos', meaning: 'Pasa el cursor para aislar una curva; haz clic para ocultar/mostrar ese dominio y ver su estado en vivo.', example: 'Punto verde/naranja/rojo' },
        ],
        points: [
          { label: 'Pausa para Análisis Forense', desc: 'Pulsa «Pausar» para congelar la línea de tiempo y recorrer los picos exactos con el cursor.', tone: 'info' },
          { label: 'Iconos Bancarios Dinámicos', desc: 'Cada dominio y servicio recibe automáticamente un icono minimalista acorde a su función bancaria.', tone: 'violet' },
        ],
        actionTip: 'Combina la vista «Latidos» con «Nodos IP» para detectar si un pico de latencia afecta a un dominio o a todo un servidor.',
      },
      {
        id: 'rules-wav',
        shortTitle: 'Reglas y Alertas WAV',
        icon: 'volume-2',
        badge: 'OPERACIÓN 24/7',
        title: 'Reglas en Caliente (./rules_ibs), Temas y Alertas Sonoras',
        summary:
          'Administra targets AS400 sin reiniciar Sandra, configura temas visuales globales (Pastel, NOC Nocturno, Alto Contraste) y descarga tonos PCM .WAV.',
        points: [
          { label: 'Encender / Apagar + Persistir', desc: 'El ícono de marcador junto a Encender/Apagar guarda el estado en auto_start de targets.json.', tone: 'green' },
          { label: 'Perfiles Compartibles', desc: 'Exporta o comparte por enlace URL tu configuración de tarjetas, tema y alertas con toda la sala NOC.', tone: 'info' },
        ],
        actionTip: 'Presiona ESC en cualquier momento para cerrar el modal o guía abierta sin perder el contexto del tablero.',
      },
      {
        id: 'histeresis',
        shortTitle: 'Histéresis (Anti-Flapping)',
        icon: 'shield',
        badge: 'ESTABILIDAD SRE',
        title: 'Histéresis: Estabilización de Estados y Prevención de Falsas Alarmas',
        summary:
          'La histéresis en el monitor IBS evita el efecto rebote (flapping) ante micro-cortes o picos aislados de red: exige acumulación de fallos consecutivos antes de confirmar una caída o abrir el Circuit Breaker.',
        fields: [
          { name: 'consecutive_failures', meaning: 'Cantidad de sondeos fallidos seguidos acumulados por el canal antes de escalar severidad.', example: '3 fallos seguidos' },
          { name: 'red_cycles', meaning: 'Ciclos completos en estado ROJO confirmados tras superar la ventana de tolerancia.', example: '2 ciclos ROJO' },
          { name: 'failure_threshold', meaning: 'Umbral de fallos consecutivos configurado en targets.json para activar el Circuit Breaker.', example: '3' },
          { name: 'circuit_breaker_backoff_ms', meaning: 'Tiempo de enfriamiento en el que se pausa el sondeo agresivo cuando el CB está abierto.', example: '30000 ms' },
        ],
        points: [
          { label: 'Anti-Flapping en Red', desc: 'Un único timeout aislado marca advertencia sin disparar alarma crítica ni abrir el circuito de inmediato.', tone: 'yellow' },
          { label: 'Confirmación en Inspector', desc: 'En el Inspector de Canal la métrica «Fallos / Ciclos Rojo» muestra exactamente la histéresis acumulada en tiempo real.', tone: 'info' },
          { label: 'Disparo de Circuit Breaker', desc: 'Al alcanzar failure_threshold, el canal entra en CB abierto y protege los prestart jobs del AS/400 contra saturación.', tone: 'red' },
          { label: 'Recuperación Limpia', desc: 'Al responder correctamente en L4 y L7, consecutive_failures vuelve a 0 y el canal retorna a VERDE.', tone: 'green' },
        ],
        actionTip: 'Abre el Inspector de cualquier canal en el NOC para revisar su contador «Fallos / Ciclos Rojo» y confirmar si está en caída real o en histéresis transitoria.',
      },
    ],
  },

  'applications-git': {
    id: 'applications-git',
    title: 'Guía Interactiva · Aplicaciones, Git y Menús',
    subtitle: 'Gestión de repositorios en vivo, ramas, puntos de montaje y constructor de menús',
    icon: 'layers',
    topics: [
      {
        id: 'git-ops',
        shortTitle: 'Ciclo Git en Servidor',
        icon: 'git-pull-request',
        badge: 'DESPLIEGUE GIT',
        title: 'Clonar, Actualizar (Pull), Fusionar (Merge) e Historial',
        summary:
          'Administra el código de tus aplicaciones web directamente sobre el servidor Sandra con telemetría en vivo por WebSocket.',
        points: [
          { label: 'Clonar / Pull', desc: 'Descarga inicialmente el repositorio o trae los últimos commits de la rama configurada.', tone: 'green' },
          { label: 'Fusionar Ramas (Merge)', desc: 'Disponible cuando el proyecto maneja múltiples ramas; permite elegir origen, destino y estrategia.', tone: 'violet' },
          { label: 'Historial de Commits', desc: 'El botón de terminal abre el log estructurado para auditar quién y cuándo modificó la app.', tone: 'info' },
        ],
        actionTip: 'Ejecuta Pull y revisa el historial de commits antes de lanzar una fusión hacia la rama productiva.',
      },
      {
        id: 'menus',
        shortTitle: 'Constructor de Menús',
        icon: 'list',
        badge: 'NAVEGACIÓN',
        title: 'Configuración de Menús, Rutas e Íconos',
        summary:
          'Define la barra lateral del sistema, agrupadores padre/hijo, rutas Angular e íconos Feather asociados a cada perfil.',
        points: [
          { label: 'Jerarquía Limpia', desc: 'Agrupa vistas relacionadas bajo nodos colapsables para mantener una navegación rápida.', tone: 'info' },
          { label: 'Íconos Sanitizados', desc: 'Usa el selector de íconos integrado para garantizar nombres válidos de Feather Icons.', tone: 'green' },
        ],
        actionTip: 'Después de crear una ruta nueva en el menú, recuerda vincularla al Rol/Perfil correspondiente en Seguridad.',
      },
    ],
  },

  'tasks-vault-audit': {
    id: 'tasks-vault-audit',
    title: 'Guía Interactiva · Tareas, Procesos y Auditoría',
    subtitle: 'Supervisión de procesos en ejecución, historial de herramientas y trazabilidad',
    icon: 'database',
    topics: [
      {
        id: 'processes',
        shortTitle: 'Procesos en Ejecución',
        icon: 'cpu',
        badge: 'TIEMPO REAL',
        title: 'Monitor de Procesos del Servidor e Historial Sandra',
        summary:
          'Combina la vista de procesos activos del sistema operativo con el historial reciente de ejecuciones de herramientas Sandra.',
        points: [
          { label: 'Telemetría en Vivo', desc: 'Identifica procesos activos, estado y duración para detectar tareas colgadas o sobrecarga.', tone: 'green' },
          { label: 'Regreso Rápido a Funciones', desc: 'Usa el botón «← Funciones» en la cabecera para volver directo al catálogo de scripts.', tone: 'info' },
        ],
        actionTip: 'Filtra y pagina la tabla cuando haya alto volumen de ejecuciones para aislar un proceso específico.',
      },
      {
        id: 'audit',
        shortTitle: 'Bóveda y Bitácora',
        icon: 'shield',
        badge: 'AUDITORÍA ISO',
        title: 'Bóveda, Crontab e Investigación Forense',
        summary:
          'Respalda el cumplimiento operativo y de seguridad mediante tareas programadas auditables y bitácoras inmutables.',
        points: [
          { label: 'Crontab y Reportes', desc: 'Automatiza extracciones y procesos nocturnos con registro de resultado.', tone: 'yellow' },
          { label: 'Trazas y Sensores', desc: 'En Investigación puedes reconstruir línea por línea cualquier evento o incidente.', tone: 'violet' },
        ],
        actionTip: 'Consulta la bitácora por rango horario exacto al investigar alertas reportadas en el Monitor NOC.',
      },
    ],
  },
};
