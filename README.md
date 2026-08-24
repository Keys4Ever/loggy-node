# @loggy-logs/node

La integración oficial de [Loggy](https://github.com/keys4ever/loggy-stack) para
aplicaciones Node.js y NestJS.

Loggy reúne los logs de tus aplicaciones en un solo lugar para que puedas
buscar problemas, entender qué está ocurriendo y recibir alertas cuando algo
necesita atención. Este paquete se encarga de generar esos logs con el formato
que Loggy entiende.

## Cómo funciona

```text
Tu aplicación → @loggy-logs/node → archivo de logs → Loggy Agent → Loggy
```

La aplicación escribe sus eventos localmente y
[Loggy Agent](https://github.com/keys4ever/loggy-agent) se ocupa de enviarlos de
forma segura. Así, un problema de red o una caída temporal de Loggy nunca
interrumpe tu aplicación.

## Instalación

```bash
pnpm add @loggy-logs/node
```

También puedes instalarlo con npm:

```bash
npm install @loggy-logs/node
```

Requiere Node.js 20 o superior.

## Primer log

```ts
import { createLogger } from "@loggy-logs/node";

const logger = createLogger({
  serviceName: "mi-aplicacion",
  environment: process.env.NODE_ENV ?? "development",
  destination: {
    type: "file",
    path: "./logs/app.jsonl"
  }
});

logger.info("La aplicación está lista");

logger.error("No se pudo conectar a Redis", {
  error: new Error("Connection refused")
});
```

Si no indicas un archivo, los logs se escriben en la salida estándar de la
aplicación.

## NestJS

El paquete incluye una integración para NestJS que registra automáticamente
las peticiones HTTP y reemplaza el logger interno de Nest.

```ts
// app.module.ts
import { Module } from "@nestjs/common";
import { LoggyLogsModule } from "@loggy-logs/node/nest";

@Module({
  imports: [
    LoggyLogsModule.forRoot({
      serviceName: "mi-api",
      environment: process.env.NODE_ENV ?? "development",
      destination: {
        type: "file",
        path: "./logs/app.jsonl"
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

Cada petición incluye su método, ruta, estado HTTP, duración y un identificador
que permite seguirla entre varios logs.

## Qué incluye

- Niveles `trace`, `debug`, `info`, `warn`, `error` y `fatal`.
- Soporte para Node.js, NestJS, ESM y CommonJS.
- Contexto compartido para relacionar todos los logs de una petición.
- Rotación de archivos para evitar que crezcan sin límite.
- Protección automática de contraseñas, tokens, cookies y API keys.
- Manejo seguro de errores y referencias circulares.

El logger no envía datos por Internet y no necesita la API key de Loggy. Esa
responsabilidad pertenece a Loggy Agent.

## Ecosistema Loggy

- [SDK para Node.js](https://github.com/keys4ever/loggy-node)
- [Agent](https://github.com/keys4ever/loggy-agent)
- [API](https://github.com/keys4ever/loggy-api)
- [Infraestructura y documentación](https://github.com/keys4ever/loggy-stack)
- [Aplicación web](https://github.com/keys4ever/loggy-web)

Estos repositorios se publicarán progresivamente mientras Loggy avanza hacia
su primera versión pública.

## Desarrollo

```bash
pnpm install
pnpm check
```

## Licencia

[MIT](./LICENSE)
