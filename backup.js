/* Rahmani Store - Secure Backup and Restore */

(() => {
  "use strict";

  const FORMAT = "RAHMANI_STORE_BACKUP";
  const DB_NAME = "RahmaniStoreDB";

  function getDatabase() {
    if (!window.RahmaniDB || !window.RahmaniDB.open) {
      throw new Error("پایگاه داده فروشگاه در دسترس نیست.");
    }

    return window.RahmaniDB.open();
  }

  function requestResult(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(
        request.error || new Error("خواندن اطلاعات ناموفق بود.")
      );
    });
  }

  async function createBackup() {
    const db = await getDatabase();

    try {
      const names = Array.from(db.objectStoreNames);
      const transaction = db.transaction(names, "readonly");
      const data = {};

      await Promise.all(names.map(async name => {
        data[name] = await requestResult(
          transaction.objectStore(name).getAll()
        );
      }));

      return {
        format: FORMAT,
        database: DB_NAME,
        databaseVersion: db.version,
        createdAt: new Date().toISOString(),
        storeNames: names,
        data
      };

    } finally {
      db.close();
    }
  }

  function downloadBackupData(backup, prefix) {
    const blob = new Blob(
      [JSON.stringify(backup, null, 2)],
      { type: "application/json" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    const date = new Date()
      .toISOString()
      .replace(/[:.]/g, "-");

    link.href = url;
    link.download = prefix + date + ".json";

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function downloadBackup() {
    const backup = await createBackup();

    downloadBackupData(
      backup,
      "Rahmani-Store-Backup-"
    );
  }

  function getNestedValue(record, keyPath) {
    let value = record;

    for (const part of keyPath.split(".")) {
      if (
        value === null ||
        value === undefined ||
        typeof value !== "object"
      ) {
        return undefined;
      }

      value = value[part];
    }

    return value;
  }

  function validateBackup(backup, db) {
    if (
      !backup ||
      typeof backup !== "object" ||
      Array.isArray(backup) ||
      backup.format !== FORMAT ||
      backup.database !== DB_NAME ||
      !Number.isInteger(backup.databaseVersion) ||
      !Array.isArray(backup.storeNames) ||
      !backup.data ||
      typeof backup.data !== "object" ||
      Array.isArray(backup.data)
    ) {
      throw new Error(
        "این فایل، پشتیبان معتبر فروشگاه رحمانی نیست."
      );
    }

    if (backup.databaseVersion !== db.version) {
      throw new Error(
        "نسخه فایل پشتیبان با نسخه فعلی برنامه سازگار نیست."
      );
    }

    const currentNames = Array.from(db.objectStoreNames).sort();
    const backupNames = [...backup.storeNames].sort();

    if (
      new Set(backup.storeNames).size !== backup.storeNames.length ||
      JSON.stringify(currentNames) !== JSON.stringify(backupNames)
    ) {
      throw new Error(
        "ساختار جدول‌های فایل پشتیبان متفاوت است."
      );
    }

    for (const name of currentNames) {
      const records = backup.data[name];

      if (!Array.isArray(records)) {
        throw new Error(
          "اطلاعات جدول «" + name + "» ناقص است."
        );
      }

      const store = db.transaction(name, "readonly")
        .objectStore(name);

      const keyPath = store.keyPath;
      const autoIncrement = store.autoIncrement;

      for (let i = 0; i < records.length; i++) {
        const record = records[i];

        if (
          !record ||
          typeof record !== "object" ||
          Array.isArray(record)
        ) {
          throw new Error(
            "ساختار یکی از رکوردهای جدول «" + name + "» معتبر نیست."
          );
        }

        if (keyPath !== null) {
          const paths = Array.isArray(keyPath)
            ? keyPath
            : [keyPath];

          for (const path of paths) {
            const value = getNestedValue(record, path);

            if (
              value === undefined ||
              value === null
            ) {
              if (!autoIncrement) {
                throw new Error(
                  "شناسه یک رکورد در جدول «" + name + "» ناقص است."
                );
              }
            }
          }
        }
      }
    }
  }

  async function restoreBackup(file) {
    if (!file) {
      throw new Error("فایل پشتیبان انتخاب نشده است.");
    }

    let backup;

    try {
      const fileText = await file.text();
      backup = JSON.parse(fileText);
    } catch {
      throw new Error(
        "خواندن فایل ناموفق بود یا ساختار JSON معتبر نیست."
      );
    }

    const db = await getDatabase();

    try {
      validateBackup(backup, db);

      // تهیه نسخه پشتیبان از اطلاعات فعلی
      const safetyBackup = await createBackup();

      // دانلود نسخه ایمنی پیش از جایگزینی اطلاعات
      downloadBackupData(
        safetyBackup,
        "Rahmani-Store-Before-Restore-"
      );

      // جایگزینی اطلاعات در یک تراکنش واحد
      await new Promise((resolve, reject) => {
        let transaction;

        try {
          transaction = db.transaction(
            Array.from(db.objectStoreNames),
            "readwrite"
          );

          transaction.oncomplete = () => resolve(true);

          transaction.onerror = () => {
            reject(
              transaction.error ||
              new Error("خطا در بازیابی اطلاعات.")
            );
          };

          transaction.onabort = () => {
            reject(
              transaction.error ||
              new Error(
                "بازیابی لغو شد؛ اطلاعات قبلی حفظ شدند."
              )
            );
          };

          for (const name of Array.from(db.objectStoreNames)) {
            const store = transaction.objectStore(name);

            store.clear();

            for (const record of backup.data[name]) {
              store.put(record);
            }
          }

        } catch (error) {
          if (transaction) {
            try {
              transaction.abort();
            } catch {}
          }

          reject(error);
        }
      });

      return true;

    } finally {
      db.close();
    }
  }

  window.RahmaniBackup = {
    create: createBackup,
    download: downloadBackup,
    restore: restoreBackup
  };

})();
