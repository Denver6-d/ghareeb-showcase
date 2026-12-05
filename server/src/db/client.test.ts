import { randomUUID } from "node:crypto";
import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import pg from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PgBlockStore } from "./block-store.js";
import { connectDatabase, poolConfig, type DatabaseConnection, type DatabaseHooks } from "./client.js";
import { StoreUnavailableError } from "./errors.js";

// The real connection pool (node-postgres) against a small fake PostgreSQL server: a TCP
// server in this process that speaks just enough of the protocol to accept a connection and
// answer every statement with "no rows". It can refuse, delay or drop connections, which is
// what a hosted database does when it goes to sleep (Neon) or restarts.

const SSL_REQUEST = 80877103;
const STARTUP = 196608;

const int32 = (value: number): Buffer => {
  const buffer = Buffer.alloc(4);
  buffer.writeInt32BE(value);
  return buffer;
};
const message = (type: string, body: Buffer = Buffer.alloc(0)): Buffer =>
  Buffer.concat([Buffer.from(type), int32(body.length + 4), body]);
const AUTH_OK = message("R", int32(0));
const READY = message("Z", Buffer.from("I"));
const NO_ROWS = message("C", Buffer.from("SELECT 0\0"));
const errorResponse = (code: string): Buffer =>
  message("E", Buffer.from(`SFATAL\0C${code}\0Mpassword authentication failed for user "secret-user"\0\0`));

class FakePostgres {
  /** The first protocol code of every connection: SSL_REQUEST or STARTUP. */
  readonly firstCodes: number[] = [];
  /** How many connections got as far as the startup message. */
  connections = 0;
  /** How many statements arrived. */
  statements = 0;
  /** This many of the next connections are cut during startup. */
  refuseNext = 0;
  /** Answers the startup with this error code instead of accepting. */
  rejectWith: string | undefined;
  /** Waits this long before accepting, like a database that is waking up. */
  wakeUpMs = 0;
  /** Cuts the connection when a statement arrives, without answering. */
  dropOnStatement = false;

  private readonly sockets = new Set<Socket>();
  private readonly server: Server;

  constructor() {
    this.server = createServer((socket) => this.accept(socket));
  }

  async listen(): Promise<number> {
    await new Promise<void>((resolve) => this.server.listen(0, "127.0.0.1", resolve));
    return (this.server.address() as AddressInfo).port;
  }

  /** Cuts every open connection, as a database going to sleep does. */
  dropAll(): void {
    for (const socket of this.sockets) socket.destroy();
  }

  async close(): Promise<void> {
    this.dropAll();
    await new Promise((resolve) => this.server.close(resolve));
  }

  private accept(socket: Socket): void {
    this.sockets.add(socket);
    socket.on("close", () => this.sockets.delete(socket));
    socket.on("error", () => {});
    let buffered = Buffer.alloc(0);
    let started = false;
    socket.on("data", (chunk: Buffer) => {
      buffered = Buffer.concat([buffered, chunk]);
      for (;;) {
        if (!started) {
          if (buffered.length < 8) return;
          const length = buffered.readInt32BE(0);
          if (buffered.length < length) return;
          const code = buffered.readInt32BE(4);
          buffered = buffered.subarray(length);
          this.firstCodes.push(code);
          if (code === SSL_REQUEST) {
            // "No TLS here". A client that insists on TLS gives up.
            socket.write("N");
            continue;
          }
          this.connections++;
          if (this.refuseNext > 0) {
            this.refuseNext--;
            socket.destroy();
            return;
          }
          if (this.rejectWith !== undefined) {
            socket.end(errorResponse(this.rejectWith));
            return;
          }
          started = true;
          setTimeout(() => socket.write(Buffer.concat([AUTH_OK, READY])), this.wakeUpMs);
          continue;
        }
        if (buffered.length < 5) return;
        const type = String.fromCharCode(buffered[0] as number);
        const length = buffered.readInt32BE(1);
        if (buffered.length < length + 1) return;
        buffered = buffered.subarray(length + 1);
        if (type === "Q" || type === "P") {
          this.statements++;
          if (this.dropOnStatement) {
            socket.destroy();
            return;
          }
        }
        if (type === "Q") socket.write(Buffer.concat([NO_ROWS, READY]));
        else if (type === "P") socket.write(message("1"));
        else if (type === "B") socket.write(message("2"));
        else if (type === "D") socket.write(message("n"));
        else if (type === "E") socket.write(NO_ROWS);
        else if (type === "S") socket.write(READY);
        else if (type === "X") socket.end();
      }
    });
  }
}

let server: FakePostgres;
let port: number;
let connection: DatabaseConnection | undefined;
let idleErrors: string[];
let retries: string[];

beforeEach(async () => {
  server = new FakePostgres();
  port = await server.listen();
  idleErrors = [];
  retries = [];
});
afterEach(async () => {
  await connection?.close().catch(() => {});
  connection = undefined;
  await server.close();
});

const url = (query = ""): string => `postgres://ghareeb_app:secret-password@127.0.0.1:${port}/ghareeb${query}`;

const connect = (query = "", hooks: DatabaseHooks = {}): DatabaseConnection => {
  connection = connectDatabase(url(query), {
    onIdleError: (code) => idleErrors.push(code),
    onConnectRetry: (code) => retries.push(code),
    connectRetryDelayMs: 0,
    ...hooks,
  });
  return connection;
};

/** One store call, as a sign-in makes it: the account's blocks. It runs one statement. */
const signInQuery = (database: DatabaseConnection): Promise<void> => new PgBlockStore(database.db).load(randomUUID());

const until = async (condition: () => boolean, what: string): Promise<void> => {
  const deadline = Date.now() + 3000;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};

const rejection = async (run: () => Promise<unknown>): Promise<unknown> => {
  try {
    await run();
  } catch (err) {
    return err;
  }
  throw new Error("expected a rejection");
};

describe("TLS, from the connection URL", () => {
  it("sslmode=require (a Neon URL): the first thing sent is the request for TLS", async () => {
    const database = connect("?sslmode=require&channel_binding=require");
    // The fake server has no TLS, so the client refuses to go on: nothing is sent in the clear.
    const thrown = await rejection(() => signInQuery(database));
    expect(thrown).toBeInstanceOf(StoreUnavailableError);
    expect(server.firstCodes.length).toBeGreaterThan(0);
    expect(new Set(server.firstCodes)).toEqual(new Set([SSL_REQUEST]));
    expect(server.connections).toBe(0);
    expect(server.statements).toBe(0);
  });

  it("no sslmode (a local PostgreSQL): connects without TLS", async () => {
    await signInQuery(connect());
    expect(server.firstCodes).toEqual([STARTUP]);
    expect(server.statements).toBe(1);
  });

  it("require, prefer and verify-ca are used as verify-full: the certificate is checked", () => {
    for (const mode of ["require", "prefer", "verify-ca", "verify-full"]) {
      const config = poolConfig(`postgres://u:p%40ss@db.example.com/ghareeb?sslmode=${mode}&channel_binding=require`);
      expect(config.connectionString).toBe(
        "postgres://u:p%40ss@db.example.com/ghareeb?sslmode=verify-full&channel_binding=require",
      );
      // What node-postgres makes of it: TLS on, and nothing that turns the checks off.
      const client = new pg.Client(config);
      expect(client.ssl).toEqual({});
      expect(client.host).toBe("db.example.com");
      expect(client.password).toBe("p@ss");
    }
    expect(poolConfig("postgres://u:p@h/d?application_name=x&sslmode=require").connectionString).toBe(
      "postgres://u:p@h/d?application_name=x&sslmode=verify-full",
    );
  });

  it("leaves every other URL as it is", () => {
    for (const unchanged of [
      "postgres://u:p@localhost:5432/ghareeb",
      "postgres://u:p@localhost/ghareeb?sslmode=disable",
      "postgres://u:sslmode=require@localhost/ghareeb",
      "postgres://u:p@localhost/ghareeb?sslmode=required",
    ]) {
      expect(poolConfig(unchanged).connectionString).toBe(unchanged);
    }
    expect(new pg.Client(poolConfig("postgres://u:p@localhost:5432/ghareeb")).ssl).toBe(false);
  });

  it("the pool is small, gives up on a connection in time, and closes idle connections quickly", () => {
    expect(poolConfig(url())).toMatchObject({ max: 10, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 10_000 });
  });
});

describe("an idle connection dropped by the database (it went to sleep, or restarted)", () => {
  it("does not crash the process: the pool's error handler gets a code and nothing else", async () => {
    const database = connect();
    await signInQuery(database);
    expect(idleErrors).toEqual([]);

    server.dropAll();
    await until(() => idleErrors.length > 0, "the idle error");
    expect(idleErrors).toHaveLength(1);
    expect(idleErrors[0]).toMatch(/^[A-Za-z0-9_]{1,40}$/);
  });

  it("has a handler even when no hook is given (npm run db:migrate)", async () => {
    connection = connectDatabase(url());
    await signInQuery(connection);
    server.dropAll();
    // Without the handler, the pool's "error" event would be an uncaught exception here.
    await new Promise((resolve) => setTimeout(resolve, 100));
    await signInQuery(connection);
    expect(server.connections).toBe(2);
  });

  it("the next sign-in opens a new connection and works", async () => {
    const database = connect();
    await signInQuery(database);
    server.dropAll();
    await until(() => idleErrors.length > 0, "the idle error");

    await signInQuery(database);
    expect(server.connections).toBe(2);
    expect(server.statements).toBe(2);
    expect(retries).toEqual([]);
  });

  it("a sign-in while the database is still waking up waits for it", async () => {
    server.wakeUpMs = 300;
    const started = Date.now();
    await signInQuery(connect());
    expect(Date.now() - started).toBeGreaterThanOrEqual(250);
    expect(retries).toEqual([]);
  });
});

describe("a connection that cannot be opened is tried once more", () => {
  it("the second attempt works: the sign-in does not notice", async () => {
    server.refuseNext = 1;
    await signInQuery(connect());
    expect(server.connections).toBe(2);
    expect(server.statements).toBe(1);
    expect(retries).toHaveLength(1);
    expect(retries[0]).toMatch(/^[A-Za-z0-9_]{1,40}$/);
  });

  it("only once: two failures in a row fail the call, with a code only", async () => {
    server.refuseNext = 2;
    const thrown = await rejection(() => signInQuery(connect()));
    expect(thrown).toBeInstanceOf(StoreUnavailableError);
    expect(server.connections).toBe(2);
    expect(retries).toHaveLength(1);
    expect(`${String(thrown)} ${JSON.stringify(thrown)}`).not.toContain("secret-password");
    // The pool is still usable afterwards.
    await signInQuery(connection!);
    expect(server.connections).toBe(3);
  });

  it("also for a transaction, which opens its connection another way", async () => {
    server.refuseNext = 1;
    const database = connect();
    await database.db.transaction(async () => {});
    expect(server.connections).toBe(2);
    expect(retries).toHaveLength(1);
  });

  it("not when the database itself says no (wrong password): one attempt, the code, no message", async () => {
    server.rejectWith = "28P01";
    const thrown = await rejection(() => signInQuery(connect()));
    expect(thrown).toBeInstanceOf(StoreUnavailableError);
    expect((thrown as StoreUnavailableError).code).toBe("28P01");
    expect(server.connections).toBe(1);
    expect(retries).toEqual([]);
    expect(`${String(thrown)} ${JSON.stringify(thrown)}`).not.toContain("secret-user");
  });

  it("a refused connection (nothing listens) is tried twice too, then fails with its code", async () => {
    await server.close();
    const thrown = await rejection(() => signInQuery(connect()));
    expect((thrown as StoreUnavailableError).code).toBe("ECONNREFUSED");
    expect(retries).toEqual(["ECONNREFUSED"]);
  }, 15_000);
});

describe("a statement that fails on an open connection is NOT sent again", () => {
  it("fails once with a code; the following call uses a new connection", async () => {
    const database = connect();
    await signInQuery(database);
    server.dropOnStatement = true;
    const thrown = await rejection(() => signInQuery(database));
    expect(thrown).toBeInstanceOf(StoreUnavailableError);
    // The statement reached the server once, and only once: it may have run.
    expect(server.statements).toBe(2);
    expect(retries).toEqual([]);

    server.dropOnStatement = false;
    await signInQuery(database);
    expect(server.statements).toBe(3);
    expect(server.connections).toBe(2);
  });
});
