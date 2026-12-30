import {
  CapacitorSQLite,
  SQLiteConnection,
} from "@capacitor-community/sqlite";

import { Capacitor } from "@capacitor/core";


const sqlite = new SQLiteConnection(
  CapacitorSQLite
);

const initializedConnections = new Map();

let connectionQueue = Promise.resolve();

const queueConnectionOperation = (
  operation
) => {
  const result = connectionQueue.then(
    operation
  );

  connectionQueue = result.catch(() => {});

  return result;
};

const assertAndroid = () => {
  if (
    Capacitor.getPlatform() !== "android" ||
    !Capacitor.isNativePlatform()
  ) {
    throw new Error(
      "Android SQLite required"
    );
  }
};

export const isSQLiteConnectionError = (
  error
) => {
  const message = String(
    error?.message || error || ""
  );

  return (
    /no available connection/i.test(message) ||
    /no connection available/i.test(message) ||
    /connection does not exist/i.test(message) ||
    /connection not found/i.test(message) ||
    /connection.*already exists/i.test(message) ||
    /database.*not open/i.test(message) ||
    /database.*closed/i.test(message) ||
    /connection.*closed/i.test(message)
  );
};

const discardConnection = async (
  databaseName
) => {
  initializedConnections.delete(
    databaseName
  );

  try {
    const connected =
      await sqlite.isConnection(
        databaseName,
        false
      );

    if (connected.result) {
      await sqlite.closeConnection(
        databaseName,
        false
      );
    }
  } catch (error) {
    if (
      !isSQLiteConnectionError(error)
    ) {
      throw error;
    }

    console.warn(
      `[SQLiteManager] Stale connection: ${databaseName}`
    );
  }
};

const openConnection = async ({
  databaseName,
  version,
  initializeSchema,
}) => {
  const connected =
    await sqlite.isConnection(
      databaseName,
      false
    );

  const db = connected.result

    ? await sqlite.retrieveConnection(
        databaseName,
        false
      )

    : await sqlite.createConnection(
        databaseName,
        false,
        "no-encryption",
        version,
        false
      );

  const opened = await db.isDBOpen();

  if (!opened.result) {
    await db.open();

    initializedConnections.delete(
      databaseName
    );
  }

  if (
    initializedConnections.get(
      databaseName
    ) !== db
  ) {
    await initializeSchema(db);

    initializedConnections.set(
      databaseName,
      db
    );

    console.info(
      `[SQLiteManager] Database ready: ${databaseName}`
    );
  }

  return db;
};

export const getSQLiteDatabase = ({
  databaseName,
  version = 1,
  initializeSchema,
}) =>
  queueConnectionOperation(async () => {
    assertAndroid();

    try {
      return await openConnection({
        databaseName,
        version,
        initializeSchema,
      });

    } catch (error) {
      initializedConnections.delete(
        databaseName
      );

      if (
        !isSQLiteConnectionError(error)
      ) {
        throw error;
      }

      console.warn(
        `[SQLiteManager] Recovering connection: ${databaseName}`
      );

      await discardConnection(
        databaseName
      );

      try {
        await CapacitorSQLite.closeConnection({
          database: databaseName,
          readonly: false,
        });
      } catch (closeError) {
        if (
          !isSQLiteConnectionError(
            closeError
          )
        ) {
          throw closeError;
        }
      }

      const recovered =
        await openConnection({
          databaseName,
          version,
          initializeSchema,
        });

      console.info(
        `[SQLiteManager] Connection recovered: ${databaseName}`
      );

      return recovered;
    }
  });
