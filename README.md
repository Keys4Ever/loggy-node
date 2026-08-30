# @loggy-logs/node

Logger oficial de [Loggy](https://github.com/Keys4Ever/loggy-stack) para Node.js
y NestJS.

Genera eventos JSON estructurados con el formato que entiende Loggy. La
aplicación escribe localmente y
[Loggy Agent](https://github.com/Keys4Ever/loggy-agent) se ocupa de la entrega,
los reintentos y los cortes de red.

```text
Aplicación → @loggy-logs/node → archivo JSONL → Loggy Agent → Loggy
```

El paquete no realiza requests HTTP y no necesita una API key. Un problema en el
servicio de observabilidad nunca debe bloquear una request de tu aplicación.

## Instalación

```bash
npm install @loggy-logs/node
```

También puedes usar:

```bash
pnpm add @loggy-logs/node
```

Requiere Node.js 20 o superior. Incluye ESM, CommonJS y tipos TypeScript.

## Uso básico

```ts
import { createLogger } from "@loggy-logs/node";

const logger = createLogger({
  serviceName: "ecommerce-api",
  serviceVersion: process.env.APP_VERSION,
  environment: process.env.NODE_ENV ?? "development",
  destination: {
    type: "file",
    path: "./logs/app.jsonl",
    maxBytes: 100 * 1024 * 1024,
    maxFiles: 5
  }
});

logger.info("Order created", {
  eventName: "order.created",
  attributes: {
    order_id: "ord_123",
    amount: 149.9,
    currency: "USD"
  }
});

logger.error("Payment provider failed", {
  eventName: "payment.failed",
  error: new Error("Connection refused"),
  attributes: {
    provider: "example-pay"
  }
});
```

Si no indicas `destination`, los eventos se escriben en stdout. Cada llamada
devuelve el evento normalizado que fue emitido.

## Niveles

```ts
logger.trace("Trace details");
logger.debug("Cache miss");
logger.info("Order created");
logger.warn("Provider is slow");
logger.error("Request failed");
logger.fatal("Process cannot continue");
```

Los niveles se convierten a `severity_text` y `severity_number` compatibles
con el contrato Loggy.

## Configuración

| Opción | Requerida | Uso |
| --- | --- | --- |
| `serviceName` | Sí | Nombre estable del servicio. |
| `serviceVersion` | No | Versión o hash del deployment. |
| `environment` | No | Entorno, por ejemplo `production`. |
| `instanceId` | No | Instancia, pod o hostname. |
| `source` | No | Fuente del evento; inicialmente `node`. |
| `destination` | No | stdout, archivo rotativo o destino personalizado. |
| `baseAttributes` | No | Atributos presentes en todos los eventos. |
| `redactKeys` | No | Keys adicionales que deben ocultarse. |
| `limits` | No | Límites de cuerpo, profundidad y cantidad de atributos. |
| `onError` | No | Callback para errores internos del logger. |

### Destino de archivo

```ts
destination: {
  type: "file",
  path: "/var/log/my-service/app.jsonl",
  maxBytes: 100 * 1024 * 1024,
  maxFiles: 5
}
```

Al rotar se generan `app.jsonl.1`, `app.jsonl.2` y sucesivos. Configura el
agent con el glob `app.jsonl*` para que siga todos los segmentos.

## Loggers derivados

Usa `child` para agregar contexto estable sin repetirlo:

```ts
const orderLogger = logger.child({
  attributes: {
    order_id: "ord_123",
    customer_id: "cus_456"
  }
});

orderLogger.info("Order validation started");
orderLogger.info("Order validation completed");
```

## Contexto asíncrono

`runWithLogContext` propaga atributos mediante `AsyncLocalStorage`:

```ts
import { runWithLogContext } from "@loggy-logs/node";

runWithLogContext(
  {
    attributes: {
      request_id: "req_123",
      correlation_id: "checkout_456"
    }
  },
  () => {
    logger.info("Processing request");
  }
);
```

Los atributos del contexto se combinan con los atributos base, del logger hijo y
de la llamada.

## NestJS

Importa la integración desde `@loggy-logs/node/nest`:

```ts
// app.module.ts
import { Module } from "@nestjs/common";
import { LoggyLogsModule } from "@loggy-logs/node/nest";

@Module({
  imports: [
    LoggyLogsModule.forRoot({
      serviceName: "ecommerce-api",
      serviceVersion: process.env.APP_VERSION,
      environment: process.env.NODE_ENV ?? "development",
      destination: {
        type: "file",
        path: "./logs/app.jsonl",
        maxBytes: 100 * 1024 * 1024,
        maxFiles: 5
      },
      http: {
        enabled: true,
        requestIdHeader: "x-request-id"
      }
    })
  ]
})
export class AppModule {}
```

Reemplaza el logger interno de Nest al iniciar:

```ts
// main.ts
import { NestFactory } from "@nestjs/core";
import { LoggyLogger } from "@loggy-logs/node/nest";

const app = await NestFactory.create(AppModule, { bufferLogs: true });
app.useLogger(app.get(LoggyLogger));
app.enableShutdownHooks();
await app.listen(process.env.PORT ?? 3000);
```

El middleware HTTP:

- conserva o genera `x-request-id`;
- devuelve el ID en el response;
- lo propaga a los logs de la request;
- registra método, ruta, path, status, duración y tamaño;
- usa `warn` para 4xx y `error` para 5xx.

Puedes desactivarlo con `http: { enabled: false }`.

## Errores y redacción

Errores, objetos anidados y referencias circulares se serializan de manera
segura. Passwords, tokens, cookies, headers de autorización y API keys se
redactan por defecto. Añade nombres propios de tu dominio mediante
`redactKeys`:

```ts
const logger = createLogger({
  serviceName: "billing",
  redactKeys: ["card_number", "security_answer"]
});
```

Los límites evitan que un evento accidentalmente enorme consuma memoria o disco
sin control.

## Cierre limpio

En procesos de larga duración, vacía y cierra el destino durante el shutdown:

```ts
await logger.flush();
await logger.close();
```

`close` debe ejecutarse una sola vez cuando la aplicación deja de producir
logs.

## Desarrollo

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm check
```

`pnpm check` ejecuta typecheck, tests y build. `prepublishOnly` repite la
misma verificación antes de publicar en npm.

## Ecosistema

- [Loggy Stack](https://github.com/Keys4Ever/loggy-stack)
- [Loggy Agent](https://github.com/Keys4Ever/loggy-agent)
- [Loggy API](https://github.com/Keys4Ever/loggy-api)
- [Loggy Web](https://github.com/Keys4Ever/loggy-web)

## Licencia

[MIT](./LICENSE)
