
/* Rahmani Store - Database Version 2 */

(() => {
  "use strict";

  const DB_NAME = "RahmaniStoreDB";
  const DB_VERSION = 2;

  const stores = {
    categories: {
      keyPath: "id",
      autoIncrement: true,
      indexes: {
        name: "name"
      }
    },

    units: {
      keyPath: "id",
      autoIncrement: true,
      indexes: {
        name: "name"
      }
    },

    lots: {
      keyPath: "id",
      autoIncrement: true,
      indexes: {
        productId: "productId",
        purchaseDate: "purchaseDate"
      }
    },

    stockMovements: {
      keyPath: "id",
      autoIncrement: true,
      indexes: {
        productId: "productId",
        date: "date",
        sourceType: "sourceType"
      }
    },

    purchases: {
      keyPath: "id",
      autoIncrement: true,
      indexes: {
        date: "date",
        partyId: "partyId"
      }
    },

    purchaseItems: {
      keyPath: "id",
      autoIncrement: true,
      indexes: {
        purchaseId: "purchaseId",
        productId: "productId"
      }
    },

    sales: {
      keyPath: "id",
      autoIncrement: true,
      indexes: {
        date: "date",
        partyId: "partyId"
      }
    },

    saleItems: {
      keyPath: "id",
      autoIncrement: true,
      indexes: {
        saleId: "saleId",
        productId: "productId"
      }
    },

    returns: {
      keyPath: "id",
      autoIncrement: true,
      indexes: {
        date: "date",
        returnType: "returnType"
      }
    },

    returnItems: {
      keyPath: "id",
      autoIncrement: true,
      indexes: {
        returnId: "returnId",
        productId: "productId"
      }
    },

    parties: {
      keyPath: "id",
      autoIncrement: true,
      indexes: {
        name: "name"
      }
    },

    payments: {
      keyPath: "id",
      autoIncrement: true,
      indexes: {
        date: "date",
        partyId: "partyId",
        cashAccountId: "cashAccountId"
      }
    },

    cashAccounts: {
      keyPath: "id",
      autoIncrement: true,
      indexes: {
        name: "name"
      }
    },

    expenses: {
      keyPath: "id",
      autoIncrement: true,
      indexes: {
        date: "date",
        category: "category"
      }
    },

    ownerWithdrawals: {
      keyPath: "id",
      autoIncrement: true,
      indexes: {
        date: "date"
      }
    },

    settings: {
      keyPath: "key"
    },

    auditLog: {
      keyPath: "id",
      autoIncrement: true,
      indexes: {
        date: "date",
        entityType: "entityType"
      }
    },

    reminders: {
      keyPath: "id",
      autoIncrement: true,
      indexes: {
        dueAt: "dueAt",
        status: "status"
      }
    },

    appMeta: {
      keyPath: "key"
    }
  };

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = event => {
        const database = request.result;

        // جدول قبلی کالاها حفظ می‌شود.
        if (!database.objectStoreNames.contains("products")) {
          database.createObjectStore("products", {
            keyPath: "id",
            autoIncrement: true
          });
        }

        // ساخت جدول‌های جدید بدون حذف اطلاعات قبلی.
        for (const [name, config] of Object.entries(stores)) {
          let store;

          if (!database.objectStoreNames.contains(name)) {
            store = database.createObjectStore(name, {
              keyPath: config.keyPath,
              autoIncrement: config.autoIncrement === true
            });
          } else {
            store = request.transaction.objectStore(name);
          }

          for (const [indexName, keyPath] of Object.entries(
            config.indexes || {}
          )) {
            if (!store.indexNames.contains(indexName)) {
              store.createIndex(indexName, keyPath, {
                unique: false
              });
            }
          }
        }
      };

      request.onsuccess = () => {
        const database = request.result;

        database.onversionchange = () => database.close();

        resolve(database);
      };

      request.onerror = () => reject(request.error);

      request.onblocked = () => {
        reject(new Error("Database upgrade is blocked."));
      };
    });
  }

  window.RahmaniDB = {
    open: openDatabase,
    name: DB_NAME,
    version: DB_VERSION
  };
})();
