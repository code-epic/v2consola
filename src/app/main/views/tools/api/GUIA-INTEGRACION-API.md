# Guía de integración y consumo de APIs — Sandra Server

> Documento técnico para desarrolladores. Explica **qué** hace cada paso al consumir los servicios del gateway Sandra Server y **por qué** se hace, con ejemplos reproducibles en varios lenguajes.

---

## 0. Introducción: qué estamos haciendo cuando consumimos un servicio

Antes de escribir código, conviene entender el flujo completo. Consumir una API de Sandra Server no es solo "hacer un POST": es ejecutar un contrato de confianza entre tu cliente y el gateway.

**Flujo de extremo a extremo:**

```text
Cliente (app, script, backend)
   │
   ├─ 1. Construye el cuerpo JSON crudo (raw body) con la operación a ejecutar
   ├─ 2. Genera una marca de tiempo (X-Timestamp, epoch en milisegundos)
   ├─ 3. Firma HMAC-SHA256(rawBody + X-Timestamp, HASH) → X-Signature
   ├─ 4. Envía la petición HTTP con Bearer JWT + cabeceras de firma
   │
   ▼
Gateway Sandra Server
   │
   ├─ 5. Valida el JWT (identidad/autorización)
   ├─ 6. Recalcula la firma con el mismo HASH y verifica X-Signature
   ├─ 7. Verifica que X-Timestamp esté dentro de la ventana permitida (anti-replay)
   ├─ 8. Enruta la petición al driver indicado (p. ej. CNXBCR)
   │
   ▼
Driver / fuente de datos (BD, procedimiento, servicio interno)
   │
   └─ 9. Ejecuta la función solicitada y devuelve la respuesta
           │
           ▼
      Cliente recibe JSON de respuesta
```

**Qué garantiza cada capa:**
- **JWT (Bearer):** identifica *quién* llama.
- **X-Signature (HMAC):** garantiza que el cuerpo *no fue alterado* en tránsito y que el cliente posee el secreto compartido (`HASH`).
- **X-Timestamp:** evita que una petición capturada sea reenviada más tarde (ataque de repetición).
- **Driver + entorno:** indican *dónde* y *contra qué* se ejecuta la función.

La idea clave: la firma se calcula sobre **el cuerpo exacto que viaja por la red**. Si un solo byte cambia (un espacio, un salto de línea, un orden de campo distinto), la firma deja de coincidir.

---

## 1. Ficha técnica del endpoint (ejemplo de referencia)

Usaremos este endpoint de forma consistente en todos los lenguajes de la guía.

| Campo | Valor |
|---|---|
| Método | `POST` |
| URL | `https://localhost/devel/api/crud:52f4e6e1f62cb2b0942b18d9222c7df9.sse` |
| Función | `BDT_CCreditoReglas` |
| Driver | `CNXBCR` |
| Entorno | `desarrollo` |
| Parámetros | `N/A` |
| Web-Api-Key / HASH (secreto de firma) | `52f4e6e1f62cb2b0942b18d9222c7df9.sse` |

**Cuerpo crudo (raw body) usado para firmar:**

```json
{"funcion":"BDT_CCreditoReglas","parametros":"","driver":"CNXBCR","entorno":"desarrollo"}
```

**Variante con contrato `IAPICore` (usada por `ApiService` en Angular):**

```json
{"funcion":"BDT_CCreditoReglas","parametros":"","valores":"","driver":"CNXBCR","entorno":"desarrollo","retorna":false}
```

> Nota: la firma se calcula siempre sobre **el cuerpo exacto que se envía**. Si usas la variante `IAPICore`, firma esa variante; si usas el cuerpo mínimo, firma el mínimo. No mezcles cuerpos.

**Fórmula de firma:**

```text
X-Signature = HMAC_SHA256( rawBody + X-Timestamp , HASH )  →  hexadecimal en minúsculas
```

---

## 2. Seguridad y firma dinámica HMAC-SHA256

Esta sección explica el **porqué** de cada cabecera. Entenderlo evita el 90% de los errores de integración.

### Resumen de cabeceras

| Cabecera | Valor de ejemplo | Obligatoria | Propósito |
|---|---|---|---|
| `Authorization` | `Bearer <JWT>` | Sí | Identidad y autorización del consumidor. El gateway rechaza peticiones sin token válido. |
| `Content-Type` | `application/json` | Sí | Declara que el cuerpo es JSON. El servidor lo parsea según este tipo. |
| `Web-Api-Key` | `52f4e6e1f62cb2b0942b18d9222c7df9.sse` | Sí | Identificador de la clave de API. Permite al gateway localizar el secreto con el que verificará la firma. |
| `X-Timestamp` | `1718000000000` | Sí | Momento de creación de la petición (epoch en **milisegundos**, 13 dígitos). Limita la ventana de validez y mitiga replay. |
| `X-Signature` | `a3f1...` (hex minúsculas) | Sí | Prueba criptográfica de integridad y posesión del secreto. |

### ¿Por qué HMAC-SHA256?

- **Integridad:** cualquier modificación del cuerpo cambia el hash.
- **Autenticidad:** solo quien conoce el `HASH` puede producir una firma válida.
- **Sin transmitir el secreto:** el `HASH` nunca viaja en la petición; viaja la firma derivada.

### ¿Cómo se construye la firma?

1. Tomar el cuerpo **crudo** exactamente como se enviará (`rawBody`). Es un string, no un objeto re-serializado.
2. Obtener el tiempo actual en milisegundos desde epoch (13 dígitos). Ejemplo: `1718000000123`.
3. Concatenar: `mensaje = rawBody + X-Timestamp` (concatenación de strings, sin separador).
4. Calcular `HMAC-SHA256(mensaje, HASH)`.
5. Codificar el resultado en **hexadecimal minúsculas**.

**Pseudocódigo:**

```text
rawBody    = '{"funcion":"BDT_CCreditoReglas","parametros":"","driver":"CNXBCR","entorno":"desarrollo"}'
timestamp  = '1718000000123'          // string de 13 dígitos
mensaje    = rawBody + timestamp       // concatenación directa
signature  = hex_lower( HMAC_SHA256(key=HASH, message=mensaje) )
```

### ¿Por qué el timestamp en milisegundos (13 dígitos)?

El gateway valida la ventana temporal con precisión de milisegundos. Un timestamp en segundos (10 dígitos) quedará fuera de ventana o será rechazado. Regla práctica: si tu valor parece `1718000000`, le faltan tres ceros/dígitos.

### ¿Por qué `rawBody` y no el objeto?

Porque la firma debe ser verificable por el servidor sobre los bytes recibidos. Si serializas el objeto dos veces, librerías distintas pueden cambiar espacios, orden de claves o escapes Unicode. Por eso: **serializa una vez, guarda ese string, firma ese string, envía ese mismo string**.

---

## 3. Guía paso a paso en Postman

Postman permite ejecutar un script **Pre-request** antes de cada envío. Lo usaremos para calcular `X-Timestamp` y `X-Signature` automáticamente, de modo que nunca firmes a mano.

### 3.1. Configurar la petición

1. Método: `POST`.
2. URL: `https://localhost/devel/api/crud:52f4e6e1f62cb2b0942b18d9222c7df9.sse`.
3. Pestaña **Body** → selecciona `raw` → tipo `JSON`.
4. Pega el cuerpo crudo:

```json
{"funcion":"BDT_CCreditoReglas","parametros":"","driver":"CNXBCR","entorno":"desarrollo"}
```

### 3.2. Variables (recomendado)

En el entorno/colección de Postman define:

| Variable | Valor |
|---|---|
| `sandra_jwt` | Tu token JWT (sin el prefijo `Bearer`) |
| `sandra_hash` | `52f4e6e1f62cb2b0942b18d9222c7df9.sse` |

Así no hardcodeas secretos en el script.

### 3.3. Script Pre-request

Pestaña **Pre-request Script**. Este script toma el body crudo, genera el timestamp, calcula la firma HMAC-SHA256 y hace *upsert* de las tres cabeceras:

```javascript
// Pre-request Script (Postman)
// Qué hace: firma dinámicamente la petición para que el gateway pueda verificar
// integridad (HMAC) y frescura (timestamp) en cada envío.

const hash = pm.environment.get('sandra_hash') || pm.collectionVariables.get('sandra_hash');
const jwt = pm.environment.get('sandra_jwt') || pm.collectionVariables.get('sandra_jwt');

// 1) Tomamos el cuerpo EXACTO que se enviará (raw). Si cambia, la firma cambia.
const rawBody = pm.request.body && pm.request.body.raw ? pm.request.body.raw : '';

// 2) Timestamp en milisegundos (13 dígitos). Date.now() ya devuelve ms.
const timestamp = Date.now().toString();

// 3) Firma: HMAC_SHA256(rawBody + timestamp, hash) en hexadecimal minúsculas.
const signature = CryptoJS.HmacSHA256(rawBody + timestamp, hash).toString(CryptoJS.enc.Hex);

// 4) Upsert de cabeceras (crea o actualiza) para evitar duplicados.
function upsertHeader(name, value) {
    pm.request.headers.upsert({ key: name, value: value });
}

upsertHeader('Authorization', 'Bearer ' + jwt);
upsertHeader('Content-Type', 'application/json');
upsertHeader('Web-Api-Key', hash);
upsertHeader('X-Timestamp', timestamp);
upsertHeader('X-Signature', signature);

// Log de depuración (ver en Postman Console). NO imprimir el JWT en entornos compartidos.
console.log('X-Timestamp:', timestamp);
console.log('X-Signature:', signature);
console.log('rawBody length:', rawBody.length);
```

### 3.4. Notas importantes en Postman

- **SSL autofirmado en localhost:** Postman rechaza certificados autofirmados por defecto. Ve a *Settings → General → SSL certificate verification* y desactívalo **solo para desarrollo local**. No lo desactives en entornos productivos.
- **Postman Console:** abre *View → Show Postman Console* para ver los `console.log` del Pre-request y confirmar timestamp/firma.
- **Body vacío o modificado:** si cambias el body después de ejecutar, la firma ya no coincide. El Pre-request se ejecuta justo antes del envío, así que mientras el body sea el definitivo al enviar, funciona.
- **CryptoJS:** Postman incluye CryptoJS de forma nativa en el sandbox de scripts; no hay que importarlo.

---

## 4. cURL (Bash)

cURL es útil para probar rápido desde terminal y para automatizar verificaciones en scripts/CI. Aquí se ve el proceso de forma explícita: construir el body, calcular el timestamp, calcular la firma con `openssl` y enviar.

```bash
#!/usr/bin/env bash
# Qué hace: construye la firma HMAC-SHA256 del cuerpo+timestamp y envía la petición
# al gateway Sandra con todas las cabeceras de seguridad.
set -euo pipefail

# --- Configuración (en producción léelos de variables de entorno / secret manager) ---
URL="https://localhost/devel/api/crud:52f4e6e1f62cb2b0942b18d9222c7df9.sse"
HASH="52f4e6e1f62cb2b0942b18d9222c7df9.sse"
JWT="${SANDRA_JWT:-<TU_JWT_AQUI>}"

# --- 1) Cuerpo crudo: DEBE ser exactamente el string que se enviará ---
BODY='{"funcion":"BDT_CCreditoReglas","parametros":"","driver":"CNXBCR","entorno":"desarrollo"}'

# --- 2) Timestamp en milisegundos (13 dígitos) ---
# En macOS `date +%s` da segundos; se concatenan "000" para ms (precisión de segundo).
# Para ms reales en macOS: TS="$(($(gdate +%s%N)/1000000))" (requiere coreutils).
TS="$(date +%s)000"

# --- 3) Firma HMAC-SHA256(rawBody + timestamp, HASH) en hex minúsculas ---
SIGNATURE=$(printf '%s' "${BODY}${TS}" | openssl dgst -sha256 -hmac "${HASH}" | awk '{print $2}')

# (Depuración segura: no imprimir JWT ni HASH completo en logs compartidos)
echo "X-Timestamp: ${TS}" >&2
echo "X-Signature: ${SIGNATURE}" >&2

# --- 4) Envío con todas las cabeceras ---
# -k omite verificación SSL (solo localhost/certificado autofirmado en desarrollo).
curl -sS -i -k -X POST "${URL}" \
  -H "Authorization: Bearer ${JWT}" \
  -H "Content-Type: application/json" \
  -H "Web-Api-Key: ${HASH}" \
  -H "X-Timestamp: ${TS}" \
  -H "X-Signature: ${SIGNATURE}" \
  --data-raw "${BODY}"
```

**Qué observar en la salida:**
- Código HTTP `200` y un JSON de respuesta: integración correcta.
- `401/403`: JWT inválido, expirado o sin permisos.
- Error de firma: revisa que `BODY` sea idéntico byte a byte al firmado y que `TS` sea el mismo usado en la firma.
- Error SSL en localhost: agrega `-k` (solo desarrollo) o instala el certificado de confianza.

> Nota macOS: `date +%s000` produce milisegundos con los últimos 3 dígitos en cero (precisión de segundo). Es válido si el gateway acepta una ventana amplia. Si necesitas milisegundos reales, usa `python3 -c 'import time; print(int(time.time()*1000))'`.

---

## 5. TypeScript / Angular

En Angular la lógica de firma y cabeceras se centraliza para que los componentes no repitan código de seguridad. La pieza clave es un interceptor HTTP que firma cada petición saliente.

### Qué estamos haciendo en esta capa

- Definimos un **contrato tipado** (`IAPICore`) que representa el cuerpo estándar.
- Un **servicio** encapsula la llamada HTTP.
- Un **interceptor** (`AuthInterceptorService`) y un servicio de hash (`Sha256Service`) inyectan `Authorization`, `Web-Api-Key`, `X-Timestamp` y `X-Signature` de forma transparente.
- El componente solo expresa la intención de negocio ("obtener reglas de crédito BDT").

### Contrato y servicio

```typescript
// api-core.model.ts
// Qué hace: define la estructura estándar del cuerpo que espera el gateway Sandra.
export interface IAPICore {
  funcion: string;      // Nombre de la función/procedimiento a ejecutar en el driver
  parametros: string;   // Parámetros de negocio (string JSON o vacío según contrato)
  valores: string;      // Valores auxiliares (uso según endpoint)
  driver: string;       // Driver de datos (ej. CNXBCR)
  entorno: string;      // Entorno de ejecución (ej. desarrollo, produccion)
  retorna: boolean;     // Indica si se espera retorno estructurado
}
```

```typescript
// credito-reglas.service.ts
// Qué hace: encapsula la llamada al endpoint de reglas de crédito.
// La firma HMAC y las cabeceras de seguridad las inyecta el interceptor.
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@environments/environment';
import { IAPICore } from './api-core.model';

@Injectable({ providedIn: 'root' })
export class CreditoReglasService {
  // El hash identifica la ruta/clave del recurso en el gateway.
  private readonly hash = '52f4e6e1f62cb2b0942b18d9222c7df9.sse';
  private readonly url = `${environment.API}/crud:${this.hash}`;

  constructor(private http: HttpClient) {}

  obtenerReglasCreditoBdt(): Observable<unknown> {
    // Cuerpo IAPICore: este objeto será serializado y firmado por el interceptor.
    const payload: IAPICore = {
      funcion: 'BDT_CCreditoReglas',
      parametros: '',
      valores: '',
      driver: 'CNXBCR',
      entorno: 'desarrollo',
      retorna: false,
    };

    return this.http.post<unknown>(this.url, payload);
  }
}
```

```typescript
// credito-reglas.component.ts (uso)
// Qué hace: dispara la consulta y maneja la respuesta/errores en la UI.
import { Component } from '@angular/core';
import { CreditoReglasService } from './credito-reglas.service';

@Component({
  selector: 'app-credito-reglas',
  template: `<button (click)="consultar()">Consultar reglas</button>`,
})
export class CreditoReglasComponent {
  cargando = false;

  constructor(private creditoReglasService: CreditoReglasService) {}

  consultar(): void {
    this.cargando = true;
    this.creditoReglasService.obtenerReglasCreditoBdt().subscribe({
      next: (respuesta) => {
        console.log('Respuesta del gateway:', respuesta);
        this.cargando = false;
      },
      error: (err) => {
        // Errores típicos: 401 (JWT), 403 (firma/timestamp), 5xx (driver/función).
        console.error('Error al consultar reglas de crédito:', err);
        this.cargando = false;
      },
    });
  }
}
```

### Dónde ocurre la firma (referencia de arquitectura)

- **`AuthInterceptorService`**: intercepta cada `HttpRequest`, toma el body serializado, obtiene el timestamp (`Date.now()`), calcula la firma y agrega las cabeceras `Authorization`, `Web-Api-Key`, `X-Timestamp`, `X-Signature`.
- **`Sha256Service`**: implementa el cálculo HMAC-SHA256 y devuelve el hex en minúsculas.
- **Regla crítica:** el interceptor debe firmar **el mismo string** que Angular enviará como body. Por eso la serialización y la firma deben ocurrir en un único punto.

> Si consumes el endpoint fuera de Angular (script Node, otro cliente), debes replicar la misma lógica: serializar una vez, firmar ese string, enviarlo.

---

## 6. PHP 8.1+

En PHP es común encapsular la firma y el envío en un cliente reutilizable. Esto evita duplicar criptografía en cada controlador.

### Qué estamos haciendo en esta capa

- Un **DTO** (`IAPICore`) normaliza el cuerpo.
- Un **cliente** (`SandraApiClient`) calcula el timestamp, genera el HMAC con `hash_hmac`, arma las cabeceras y ejecuta cURL.
- Se valida la respuesta HTTP y se decodifica JSON de forma segura.

```php
<?php
declare(strict_types=1);

// Qué hace: representa el contrato estándar de petición al gateway Sandra.
final class IAPICore
{
    public function __construct(
        public string $funcion,
        public string $parametros = '',
        public string $valores = '',
        public string $driver = 'CNXBCR',
        public string $entorno = 'desarrollo',
        public bool $retorna = false,
    ) {}

    /** Convierte el DTO al arreglo que se serializará como JSON. */
    public function toArray(): array
    {
        return [
            'funcion' => $this->funcion,
            'parametros' => $this->parametros,
            'valores' => $this->valores,
            'driver' => $this->driver,
            'entorno' => $this->entorno,
            'retorna' => $this->retorna,
        ];
    }
}

// Qué hace: cliente reutilizable que firma (HMAC-SHA256) y envía peticiones al gateway.
final class SandraApiClient
{
    public function __construct(
        private string $baseUrl,
        private string $hash,   // Web-Api-Key / secreto HMAC
        private string $jwt,    // Token Bearer
        private bool $verifySsl = true,
    ) {}

    /**
     * Envía un POST firmado al endpoint CRUD del gateway.
     * @throws RuntimeException en error de transporte o HTTP.
     */
    public function postCrud(IAPICore $payload): array
    {
        // 1) Serializamos UNA sola vez: este mismo string se firma y se envía.
        $rawBody = json_encode($payload->toArray(), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($rawBody === false) {
            throw new RuntimeException('No se pudo serializar el cuerpo JSON.');
        }

        // 2) Timestamp en milisegundos (13 dígitos).
        $timestamp = (string) (int) (microtime(true) * 1000);

        // 3) Firma HMAC-SHA256(rawBody + timestamp, HASH) en hex minúsculas.
        $signature = hash_hmac('sha256', $rawBody . $timestamp, $this->hash);

        $url = rtrim($this->baseUrl, '/') . '/crud:' . $this->hash;

        $headers = [
            'Authorization: Bearer ' . $this->jwt,
            'Content-Type: application/json',
            'Web-Api-Key: ' . $this->hash,
            'X-Timestamp: ' . $timestamp,
            'X-Signature: ' . $signature,
        ];

        // 4) Envío HTTP con cURL.
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $rawBody,      // raw body exacto
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 30,
            CURLOPT_SSL_VERIFYPEER => $this->verifySsl,
            CURLOPT_SSL_VERIFYHOST => $this->verifySsl ? 2 : 0,
        ]);

        $responseBody = curl_exec($ch);
        $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $curlError = curl_error($ch);
        curl_close($ch);

        if ($responseBody === false) {
            throw new RuntimeException('Error de transporte cURL: ' . $curlError);
        }

        // 5) Validación de estado HTTP y parseo seguro de JSON.
        $decoded = json_decode($responseBody, true, 512, JSON_THROW_ON_ERROR);

        if ($httpCode < 200 || $httpCode >= 300) {
            throw new RuntimeException(
                'Error HTTP ' . $httpCode . ': ' . $responseBody
            );
        }

        return $decoded;
    }
}

// --- Ejemplo de uso ---
// En producción, lee JWT/HASH desde variables de entorno, nunca los hardcodees.
$jwt = getenv('SANDRA_JWT') ?: '<TU_JWT_AQUI>';
$hash = '52f4e6e1f62cb2b0942b18d9222c7df9.sse';

$client = new SandraApiClient(
    baseUrl: 'https://localhost/devel/api',
    hash: $hash,
    jwt: $jwt,
    verifySsl: false, // SOLO desarrollo local con certificado autofirmado
);

$payload = new IAPICore(
    funcion: 'BDT_CCreditoReglas',
    parametros: '',
    valores: '',
    driver: 'CNXBCR',
    entorno: 'desarrollo',
    retorna: false,
);

try {
    $respuesta = $client->postCrud($payload);
    print_r($respuesta);
} catch (Throwable $e) {
    // Manejo de error: registrar, reintentar según política, responder al llamador.
    fwrite(STDERR, 'Fallo al consumir Sandra API: ' . $e->getMessage() . PHP_EOL);
    exit(1);
}
```

**Notas PHP:**
- `hash_hmac('sha256', $mensaje, $hash)` devuelve hex en minúsculas por defecto (exacto lo que espera el gateway).
- `microtime(true) * 1000` produce milisegundos. Se castea a entero string.
- Desactiva `SSL_VERIFYPEER` solo en desarrollo local.

---

## 7. Go (net/http)

En Go conviene construir un cliente pequeño y tipado que calcule la firma con la librería estándar (`crypto/hmac`, `crypto/sha256`). Así el binario no depende de herramientas externas.

### Qué estamos haciendo en esta capa

- Definimos `IAPICore` como struct con tags JSON.
- Serializamos el cuerpo una vez con `json.Marshal`.
- Calculamos timestamp (`UnixMilli`) y firma HMAC-SHA256 en hex.
- Enviamos con `http.NewRequestWithContext` y un `http.Client` con timeout.

```go
package main

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"time"
)

// IAPICore representa el contrato estándar de petición al gateway Sandra.
type IAPICore struct {
	Funcion    string `json:"funcion"`    // Función/procedimiento a ejecutar
	Parametros string `json:"parametros"` // Parámetros de negocio
	Valores    string `json:"valores"`    // Valores auxiliares
	Driver     string `json:"driver"`     // Driver de datos (ej. CNXBCR)
	Entorno    string `json:"entorno"`    // Entorno (ej. desarrollo)
	Retorna    bool   `json:"retorna"`    // Indica si se espera retorno estructurado
}

// SandraClient encapsula la configuración necesaria para firmar y consumir la API.
type SandraClient struct {
	BaseURL string
	Hash    string // Web-Api-Key / secreto HMAC
	JWT     string
	Client  *http.Client
}

// firmar calcula la firma HMAC-SHA256(rawBody + timestamp, hash) en hex minúsculas.
// Qué hace: produce la prueba criptográfica que el gateway verificará.
func firmar(rawBody []byte, timestamp string, hash string) string {
	mac := hmac.New(sha256.New, []byte(hash))
	mac.Write(rawBody)
	mac.Write([]byte(timestamp))
	return hex.EncodeToString(mac.Sum(nil))
}

// PostCRUD envía una petición POST firmada al endpoint CRUD.
func (c *SandraClient) PostCRUD(ctx context.Context, payload IAPICore) ([]byte, int, error) {
	// 1) Serializamos UNA sola vez: este mismo body se firma y se envía.
	rawBody, err := json.Marshal(payload)
	if err != nil {
		return nil, 0, fmt.Errorf("no se pudo serializar el body: %w", err)
	}

	// 2) Timestamp en milisegundos (13 dígitos).
	timestamp := fmt.Sprintf("%d", time.Now().UnixMilli())

	// 3) Firma HMAC-SHA256.
	signature := firmar(rawBody, timestamp, c.Hash)

	url := c.BaseURL + "/crud:" + c.Hash

	// 4) Construimos la petición con contexto (permite timeout/cancelación).
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(rawBody))
	if err != nil {
		return nil, 0, fmt.Errorf("no se pudo crear la petición: %w", err)
	}

	req.Header.Set("Authorization", "Bearer "+c.JWT)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Web-Api-Key", c.Hash)
	req.Header.Set("X-Timestamp", timestamp)
	req.Header.Set("X-Signature", signature)

	// 5) Envío.
	resp, err := c.Client.Do(req)
	if err != nil {
		return nil, 0, fmt.Errorf("error de transporte HTTP: %w", err)
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, resp.StatusCode, fmt.Errorf("no se pudo leer la respuesta: %w", err)
	}

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return respBody, resp.StatusCode, fmt.Errorf("error HTTP %d: %s", resp.StatusCode, string(respBody))
	}

	return respBody, resp.StatusCode, nil
}

func main() {
	jwt := os.Getenv("SANDRA_JWT")
	if jwt == "" {
		jwt = "<TU_JWT_AQUI>" // Solo para pruebas locales; en real usa variable de entorno.
	}

	client := &SandraClient{
		BaseURL: "https://localhost/devel/api",
		Hash:    "52f4e6e1f62cb2b0942b18d9222c7df9.sse",
		JWT:     jwt,
		Client: &http.Client{
			Timeout: 30 * time.Second,
			// Para localhost con certificado autofirmado en desarrollo, configura
			// un Transport con TLSClientConfig{InsecureSkipVerify: true} (NO en producción).
		},
	}

	payload := IAPICore{
		Funcion:    "BDT_CCreditoReglas",
		Parametros: "",
		Valores:    "",
		Driver:     "CNXBCR",
		Entorno:    "desarrollo",
		Retorna:    false,
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	body, status, err := client.PostCRUD(ctx, payload)
	if err != nil {
		fmt.Fprintln(os.Stderr, "Fallo:", err)
		os.Exit(1)
	}

	fmt.Println("HTTP", status)
	fmt.Println(string(body))
}
```

**Notas Go:**
- `time.Now().UnixMilli()` entrega milisegundos (13 dígitos) directamente.
- `hex.EncodeToString` produce hex en minúsculas.
- Para certificados autofirmados en desarrollo, usa un `http.Transport` con `TLSClientConfig: &tls.Config{InsecureSkipVerify: true}`; nunca en producción.

---

## 8. Java (Java 11+)

Esta sección muestra una implementación con la librería estándar de Java (sin dependencias externas): `java.net.http.HttpClient` para HTTP y `javax.crypto.Mac` para HMAC.

### Qué estamos haciendo en esta capa

- Definimos un **DTO** (`IAPICore`) como `record` (Java 16+) o clase simple para representar el cuerpo.
- Calculamos el timestamp con `Instant.now().toEpochMilli()`.
- Calculamos la firma con `Mac` (`HmacSHA256`) y la codificamos en hex minúsculas con `HexFormat`.
- Construimos y enviamos la petición con `HttpRequest`/`HttpClient`.
- Validamos el código HTTP y mostramos la respuesta.

> Si tu proyecto usa Java 11-15, reemplaza el `record` por una clase simple con campos públicos/constructor (ver nota al final).

```java
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;

/**
 * Cliente de ejemplo para consumir Sandra Server con firma HMAC-SHA256.
 * Qué hace: construye el cuerpo JSON, firma (body + timestamp) y envía el POST.
 */
public class SandraApiClient {

    // DTO del contrato estándar. Si usas Java 11-15, convierte esto a una clase normal.
    public record IAPICore(
            String funcion,
            String parametros,
            String valores,
            String driver,
            String entorno,
            boolean retorna
    ) {
        // Serialización JSON mínima sin dependencias externas.
        // Para producción se recomienda usar Jackson o Gson.
        public String toJson() {
            return "{"
                    + "\"funcion\":\"" + escapar(funcion) + "\","
                    + "\"parametros\":\"" + escapar(parametros) + "\","
                    + "\"valores\":\"" + escapar(valores) + "\","
                    + "\"driver\":\"" + escapar(driver) + "\","
                    + "\"entorno\":\"" + escapar(entorno) + "\","
                    + "\"retorna\":" + retorna
                    + "}";
        }

        private static String escapar(String valor) {
            if (valor == null) return "";
            return valor.replace("\\", "\\\\").replace("\"", "\\\"");
        }
    }

    private final String baseUrl;
    private final String hash; // Web-Api-Key / secreto HMAC
    private final String jwt;
    private final HttpClient httpClient;

    public SandraApiClient(String baseUrl, String hash, String jwt) {
        this.baseUrl = baseUrl;
        this.hash = hash;
        this.jwt = jwt;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();
    }

    /**
     * Calcula HMAC-SHA256(mensaje, hash) y devuelve hexadecimal en minúsculas.
     * Qué hace: genera la firma que demuestra integridad del body y posesión del secreto.
     */
    private String firmar(String mensaje, String secreto) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        SecretKeySpec keySpec = new SecretKeySpec(secreto.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
        mac.init(keySpec);
        byte[] rawHmac = mac.doFinal(mensaje.getBytes(StandardCharsets.UTF_8));
        // HexFormat.of() produce minúsculas por defecto (Java 17+).
        return HexFormat.of().formatHex(rawHmac);
    }

    /**
     * Envía el POST firmado al endpoint CRUD.
     */
    public HttpResponse<String> postCrud(IAPICore payload) throws Exception {
        // 1) Serializamos UNA sola vez: este mismo string se firma y se envía.
        String rawBody = payload.toJson();

        // 2) Timestamp en milisegundos (13 dígitos).
        String timestamp = String.valueOf(Instant.now().toEpochMilli());

        // 3) Firma HMAC-SHA256(rawBody + timestamp, hash) en hex minúsculas.
        String signature = firmar(rawBody + timestamp, this.hash);

        String url = this.baseUrl + "/crud:" + this.hash;

        // 4) Construcción de la petición con las cabeceras de seguridad.
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .timeout(Duration.ofSeconds(30))
                .header("Authorization", "Bearer " + this.jwt)
                .header("Content-Type", "application/json")
                .header("Web-Api-Key", this.hash)
                .header("X-Timestamp", timestamp)
                .header("X-Signature", signature)
                .POST(HttpRequest.BodyPublishers.ofString(rawBody, StandardCharsets.UTF_8))
                .build();

        // 5) Envío.
        return this.httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
    }

    public static void main(String[] args) throws Exception {
        // En producción, leer de variables de entorno / secret manager.
        String jwt = System.getenv().getOrDefault("SANDRA_JWT", "<TU_JWT_AQUI>");
        String hash = "52f4e6e1f62cb2b0942b18d9222c7df9.sse";
        String baseUrl = "https://localhost/devel/api";

        SandraApiClient client = new SandraApiClient(baseUrl, hash, jwt);

        IAPICore payload = new IAPICore(
                "BDT_CCreditoReglas",
                "",
                "",
                "CNXBCR",
                "desarrollo",
                false
        );

        try {
            HttpResponse<String> response = client.postCrud(payload);

            System.out.println("HTTP Status: " + response.statusCode());
            System.out.println("Body: " + response.body());

            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                System.err.println("La API respondió con error. Revisa firma, timestamp, JWT y driver.");
            }
        } catch (IOException e) {
            // Errores de red, DNS, TLS, timeout.
            System.err.println("Error de transporte: " + e.getMessage());
            throw e;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw e;
        }
    }
}
```

**Notas Java:**
- **Java 17+**: `HexFormat.of().formatHex(...)` devuelve hex minúsculas. En Java 11 puedes codificar manualmente: `String.format("%064x", new java.math.BigInteger(1, rawHmac))` (ojo con el padding) o un bucle de formateo.
- **Java 11-15**: reemplaza el `record IAPICore` por una clase con campos `final`, constructor y `toJson()`.
- **JSON en producción:** usa Jackson (`ObjectMapper`) o Gson para serializar; la serialización manual es solo para mantener el ejemplo sin dependencias.
- **SSL autofirmado en localhost:** para desarrollo, puedes configurar un `SSLContext` que confíe en el certificado local o un `TrustManager` de pruebas. No uses un trust-all en producción.
- **Raw body:** la firma se calcula sobre `rawBody + timestamp`, donde `rawBody` es el JSON exacto enviado.

---

## 9. Flutter / Dart

En Dart (Flutter o CLI) se usa `package:http` para la petición y `package:crypto` para el HMAC. La lógica es la misma: serializar una vez, firmar, enviar.

### Qué estamos haciendo en esta capa

- Definimos un modelo `IAPICore` con `toJson()`.
- Un servicio `SandraApiService` centraliza la firma y el POST.
- La UI (Widget/Provider/BLoC) solo consume el servicio y maneja estados de carga/error.

### Dependencias (`pubspec.yaml`)

```yaml
dependencies:
  http: ^1.2.0
  crypto: ^3.0.3
```

### Modelo y servicio

```dart
import 'dart:convert';
import 'package:crypto/crypto.dart';
import 'package:http/http.dart' as http;

/// Qué hace: representa el contrato estándar de petición al gateway Sandra.
class IAPICore {
  final String funcion;
  final String parametros;
  final String valores;
  final String driver;
  final String entorno;
  final bool retorna;

  const IAPICore({
    required this.funcion,
    this.parametros = '',
    this.valores = '',
    this.driver = 'CNXBCR',
    this.entorno = 'desarrollo',
    this.retorna = false,
  });

  /// Convierte el modelo a Map para serialización JSON.
  Map<String, dynamic> toJson() => {
        'funcion': funcion,
        'parametros': parametros,
        'valores': valores,
        'driver': driver,
        'entorno': entorno,
        'retorna': retorna,
      };
}

/// Qué hace: cliente reutilizable que firma (HMAC-SHA256) y envía peticiones a Sandra.
class SandraApiService {
  final String baseUrl;
  final String hash; // Web-Api-Key / secreto HMAC
  final String jwt;
  final http.Client _client;

  SandraApiService({
    required this.baseUrl,
    required this.hash,
    required this.jwt,
    http.Client? client,
  }) : _client = client ?? http.Client();

  /// Calcula HMAC-SHA256(rawBody + timestamp, hash) en hex minúsculas.
  /// Qué hace: genera la firma criptográfica que el gateway verificará.
  String _firmar(String rawBody, String timestamp) {
    final key = utf8.encode(hash);
    final message = utf8.encode(rawBody + timestamp);
    final hmac = Hmac(sha256, key);
    final digest = hmac.convert(message);
    return digest.toString(); // crypto devuelve hex en minúsculas
  }

  /// Ejecuta POST firmado contra /crud:<hash>.
  Future<Map<String, dynamic>> postCrud(IAPICore payload) async {
    // 1) Serializamos UNA sola vez: este mismo string se firma y se envía.
    final rawBody = jsonEncode(payload.toJson());

    // 2) Timestamp en milisegundos (13 dígitos).
    final timestamp = DateTime.now().millisecondsSinceEpoch.toString();

    // 3) Firma.
    final signature = _firmar(rawBody, timestamp);

    final url = Uri.parse('$baseUrl/crud:$hash');

    // 4) Envío con cabeceras de seguridad.
    final response = await _client
        .post(
          url,
          headers: {
            'Authorization': 'Bearer $jwt',
            'Content-Type': 'application/json',
            'Web-Api-Key': hash,
            'X-Timestamp': timestamp,
            'X-Signature': signature,
          },
          body: rawBody, // body crudo exacto (string)
        )
        .timeout(const Duration(seconds: 30));

    // 5) Validación de respuesta.
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw Exception(
        'Error HTTP ${response.statusCode}: ${response.body}',
      );
    }

    final decoded = jsonDecode(response.body);
    if (decoded is Map<String, dynamic>) {
      return decoded;
    }
    return {'data': decoded};
  }

  void dispose() {
    _client.close();
  }
}
```

### Ejemplo de uso en un Widget (patrón simple)

```dart
import 'package:flutter/material.dart';

/// Qué hace: pantalla mínima que consulta las reglas de crédito y muestra el resultado.
/// En producción, mueve la llamada a un Provider/BLoC/Notifier para separar UI y lógica.
class CreditoReglasPage extends StatefulWidget {
  const CreditoReglasPage({super.key});

  @override
  State<CreditoReglasPage> createState() => _CreditoReglasPageState();
}

class _CreditoReglasPageState extends State<CreditoReglasPage> {
  late final SandraApiService _api;
  String _resultado = 'Sin consultar';
  bool _cargando = false;

  @override
  void initState() {
    super.initState();
    // En producción, inyecta el servicio y lee secretos desde configuración segura.
    _api = SandraApiService(
      baseUrl: 'https://localhost/devel/api',
      hash: '52f4e6e1f62cb2b0942b18d9222c7df9.sse',
      jwt: const String.fromEnvironment('SANDRA_JWT', defaultValue: '<TU_JWT_AQUI>'),
    );
  }

  Future<void> _consultar() async {
    setState(() {
      _cargando = true;
      _resultado = 'Consultando...';
    });

    try {
      final respuesta = await _api.postCrud(const IAPICore(
        funcion: 'BDT_CCreditoReglas',
        parametros: '',
        valores: '',
        driver: 'CNXBCR',
        entorno: 'desarrollo',
        retorna: false,
      ));
      setState(() => _resultado = respuesta.toString());
    } catch (e) {
      // Manejo de error: mostrar mensaje amigable y registrar detalle técnico.
      setState(() => _resultado = 'Error: $e');
    } finally {
      setState(() => _cargando = false);
    }
  }

  @override
  void dispose() {
    _api.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Reglas de crédito BDT')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            ElevatedButton(
              onPressed: _cargando ? null : _consultar,
              child: const Text('Consultar'),
            ),
            const SizedBox(height: 16),
            Expanded(child: SingleChildScrollView(child: Text(_resultado))),
          ],
        ),
      ),
    );
  }
}
```

**Notas Dart/Flutter:**
- `DateTime.now().millisecondsSinceEpoch` devuelve milisegundos (13 dígitos).
- `digest.toString()` del paquete `crypto` entrega hex en minúsculas.
- Envía `rawBody` (string) como `body`, no el `Map`; así garantizas que firmas lo mismo que envías.
- Para certificados autofirmados en desarrollo, configura un `HttpClient` que acepte el certificado local (solo dev). No deshabilites la validación en producción.
- En Flutter, pasa secretos por `--dart-define`/`--dart-define-from-file` o almacenamiento seguro, nunca hardcodeados.

---

## 10. Errores comunes y depuración

| Síntoma | Causa probable | Qué revisar / cómo resolver |
|---|---|---|
| `401 Unauthorized` | JWT ausente, mal formado, expirado o sin permisos | Verifica el header `Authorization: Bearer <JWT>`. Confirma vigencia del token y permisos del usuario. |
| `403` / firma inválida | La firma no coincide con la calculada por el servidor | Asegura que firmas **el mismo raw body** enviado (mismos bytes). No re-serialices. Verifica que uses el `HASH` correcto. |
| `403` / timestamp fuera de ventana | Reloj desfasado o timestamp en segundos (10 dígitos) | Usa epoch en **milisegundos** (13 dígitos). Sincroniza el reloj con NTP. |
| Firma cambia en cada intento pero igual falla | El body se reconstruye con distinto orden/espacios | Serializa una sola vez, guarda el string, firma ese string, envía ese string. |
| Error SSL / certificate verify failed | Certificado autofirmado en localhost | En desarrollo: `curl -k`, Postman SSL off, o trust store local. En producción: certificado válido. |
| `400 Bad Request` | JSON mal formado o campos faltantes | Valida el JSON antes de enviar. Revisa que `funcion`, `driver` y `entorno` sean correctos. |
| `404` | URL o hash de ruta incorrecto | Confirma la URL completa, incluyendo el segmento `crud:<HASH>.sse`. |
| `5xx` del gateway/driver | Error interno en función, driver o fuente de datos | Revisa logs del servidor, nombre de `funcion`, `driver` y `entorno`. Reproduce con cURL para aislar. |
| Funciona en Postman pero no en código | El código firma un body distinto al que envía | Imprime (en desarrollo) el raw body exacto, el timestamp y la firma. Compara con Postman Console. |
| Caracteres especiales rompen la firma | Codificación distinta (UTF-8 vs otro) | Usa UTF-8 de forma consistente al serializar y al calcular el HMAC. |

### Estrategia de depuración recomendada

1. **Reproduce con cURL** (sección 4). Si cURL funciona, el problema está en tu código cliente.
2. **Compara byte a byte** el `rawBody` que firmas vs. el que envía tu cliente.
3. **Verifica el timestamp**: debe ser 13 dígitos y cercano al tiempo real.
4. **Recalcula la firma manualmente** con una herramienta conocida (openssl) usando el mismo body+timestamp.
5. **Revisa Postman Console** para ver el valor real de cabeceras y body.
6. **No depures contra producción**: usa `entorno: "desarrollo"` y localhost.

---

## 11. Checklist antes de enviar y buenas prácticas

### Checklist previo

- [ ] `URL` correcta (incluye `crud:<HASH>.sse`).
- [ ] `Authorization` con JWT vigente (`Bearer <token>`).
- [ ] `Content-Type: application/json`.
- [ ] `Web-Api-Key` igual al HASH usado para firmar.
- [ ] `X-Timestamp` en **milisegundos** (13 dígitos), generado al momento de enviar.
- [ ] `X-Signature` = HMAC-SHA256(`rawBody + X-Timestamp`, `HASH`) en **hex minúsculas**.
- [ ] El `rawBody` firmado es **exactamente** el mismo string que se envía.
- [ ] `funcion`, `driver` y `entorno` corresponden al recurso esperado.
- [ ] Certificado SSL válido (o excepción solo en desarrollo local).

### Buenas prácticas

- **No hardcodear secretos:** `JWT` y `HASH` deben venir de variables de entorno, vault o configuración segura. En frontend, nunca expongas el HASH de firma en código público si el modelo de seguridad lo considera secreto.
- **Reloj sincronizado (NTP):** la validación de timestamp falla con relojes desfasados. Mantén NTP activo en servidores y contenedores.
- **No exponer firmas en logs:** registra solo indicadores (timestamp, longitud del body, código HTTP). Nunca imprimas JWT ni HASH completos en logs compartidos.
- **Timeouts:** configura timeout de conexión y de lectura (ej. 10s/30s). Evita bloqueos indefinidos.
- **Reintentos con criterio:** reintenta solo errores transitorios (timeout, 502/503/504) y con backoff. **No** reintentes automáticamente un 4xx sin corregir la causa; y si reintentas, regenera timestamp y firma.
- **Serialización única:** una sola fuente de verdad para el body string.
- **Separación de responsabilidades:** centraliza la firma en un cliente/interceptor (como en las secciones Angular/TS, PHP, Go, Java y Dart) para no repetir criptografía.
- **Principio de mínimo privilegio:** usa JWT con los permisos mínimos necesarios para la función a invocar.
- **Trazabilidad:** propaga un identificador de correlación (si el gateway lo soporta) para rastrear peticiones en logs.

---

## Anexo A. Referencia rápida del ejemplo

```text
POST https://localhost/devel/api/crud:52f4e6e1f62cb2b0942b18d9222c7df9.sse
Authorization: Bearer <JWT>
Content-Type: application/json
Web-Api-Key: 52f4e6e1f62cb2b0942b18d9222c7df9.sse
X-Timestamp: <epoch_ms_13_digitos>
X-Signature: HMAC_SHA256(rawBody + X-Timestamp, 52f4e6e1f62cb2b0942b18d9222c7df9.sse)

rawBody:
{"funcion":"BDT_CCreditoReglas","parametros":"","driver":"CNXBCR","entorno":"desarrollo"}
```

---

*Documento generado para el ecosistema Sandra / Code-Epic. Mantener este archivo junto a las herramientas de API de la consola para referencia del equipo de integración.*