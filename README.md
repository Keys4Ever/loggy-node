# @loggy-logs/node

Logger estructurado para Node.js y NestJS que produce una línea JSON por evento
conforme a `LogEventV1`.

El paquete escribe localmente a stdout o a un archivo rotativo. No conoce API
keys, no envía datos por red y no implementa reintentos: esas responsabilidades
pertenecen a `loggy-agent`.

## Compatibilidad

- Node.js 20 o superior.
- ESM y CommonJS.
- NestJS 10 y 11 mediante `@loggy-logs/node/nest`.

## Instalación

```bash
pnpm add @loggy-logs/node
```

El nombre está reservado en el proyecto, pero la versión `0.1.0` todavía no fue
publicada en npm.

## Node.js

```ts
import { createLogger } from "@loggy-logs/node";

const logger = createLogger({
  serviceName: "url-shortener",
  serviceVersion: process.env.APP_VERSION ?? "dev",
  environment: process.env.NODE_ENV ?? "development",
  instanceId: process.env.HOSTNAME,
  destination: {
    type: "file",
    path: process.env.LOG_FILE ?? "./logs/app.jsonl",
    maxBytes: 100 * 1024 * 1024,
    maxFiles: 5
  }
});

logger.info("Short URL redirected", {
  eventName: "url.redirected",
  attributes: {
    short_code: "abc123",
    "http.request.method": "GET",
    "http.route": "/:shortCode",
    "http.response.status_code": 302
  }
});

const redisLogger = logger.child({
  attributes: { component: "redis" }
});

redisLogger.error("Redis connection failed", {
  eventName: "redis.connection.failed",
  error: new Error("Connection refused")
});

await logger.close();
```

Si no se configura `destination`, cada evento se escribe como JSONL a stdout.
El destino de archivo mantiene el orden, escribe fuera del camino síncrono de la
request y rota como `app.jsonl.1`, `app.jsonl.2`, etc.

## API

El logger expone:

- `trace`, `debug`, `info`, `warn`, `error` y `fatal`;
- `child` para atributos o recursos compartidos;
- `flush` para esperar escrituras pendientes;
- `close` para realizar el flush y cerrar el archivo ordenadamente.

Cada método recibe un mensaje y detalles opcionales:

```ts
logger.warn("Redirect was slow", {
  eventName: "url.redirect.slow",
  resource: {
    "cloud.region": "us-east-1"
  },
  attributes: {
    duration_ms: 850,
    request_id: "req-123"
  },
  traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
  spanId: "00f067aa0ba902b7"
});
```

`service.name` siempre proviene de la configuración y no puede ser reemplazado
por datos de una llamada o de un child logger.

## Contexto de request

`runWithLogContext` usa `AsyncLocalStorage`; sus atributos se incorporan a todos
los eventos creados dentro de la operación asincrónica.

```ts
import { runWithLogContext } from "@loggy-logs/node";

runWithLogContext(
  { attributes: { request_id: "req-123" } },
  async () => {
    logger.info("Work started");
    await performWork();
    logger.info("Work completed");
  }
);
```

## NestJS

```ts
// app.module.ts
import { Module } from "@nestjs/common";
import { LoggyLogsModule } from "@loggy-logs/node/nest";

@Module({
  imports: [
    LoggyLogsModule.forRoot({
      serviceName: "url-shortener",
      serviceVersion: process.env.APP_VERSION ?? "dev",
      environment: process.env.NODE_ENV ?? "development",
      destination: {
        type: "file",
        path: process.env.LOG_FILE ?? "./logs/app.jsonl"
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

```ts
// main.ts
import { NestFactory } from "@nestjs/core";
import { LoggyLogger } from "@loggy-logs/node/nest";

const app = await NestFactory.create(AppModule, { bufferLogs: true });
app.useLogger(app.get(LoggyLogger));
app.enableShutdownHooks();
await app.listen(process.env.PORT ?? 3000);
```

El middleware global:

- acepta o genera `x-request-id`;
- lo propaga mediante `AsyncLocalStorage` y en el response;
- registra método, route template, path sin query string, status, tamaño y
  duración;
- usa `INFO`, `WARN` o `ERROR` según el status HTTP.

Puede desactivarse con `http.enabled: false`.

## Redacción y límites

Se redactan recursivamente claves comunes como:

- `password` y `passwd`;
- `authorization` y `proxy-authorization`;
- `cookie` y `set-cookie`;
- `token`, `access-token` y `refresh-token`;
- `apiKey`, `secret`, `client-secret` y `private-key`.

La comparación ignora mayúsculas, guiones y underscores. Pueden agregarse claves
mediante `redactKeys`.

La redacción opera por nombre de campo. No puede detectar de forma confiable un
secreto concatenado dentro del texto libre de `body`; la aplicación no debe
registrar esos valores.

También se limitan el tamaño de strings y mensajes, profundidad, cantidad de
atributos y elementos de arrays. Referencias circulares se convierten en
`[Circular]`, y objetos `Error` conservan nombre, mensaje, stack, `cause` y
propiedades adicionales.

## Fallos del logger

Las fallas de serialización o escritura no se propagan hacia la aplicación. Se
pueden observar sin crear un ciclo de logging mediante `onError`:

```ts
const logger = createLogger({
  serviceName: "url-shortener",
  onError(error) {
    process.stderr.write(`[loggy-logs] ${error.message}\n`);
  }
});
```

## Desarrollo

```bash
pnpm install
pnpm check
```

`pnpm check` ejecuta typecheck, pruebas de contrato/comportamiento y builds ESM
y CommonJS. El schema V1 fijado para tests se compara con el schema canónico del
repositorio vecino `loggy-stack` cuando está disponible.
