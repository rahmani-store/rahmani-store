/* Rahmani Store - Backup and Restore */

(() => {
  "use strict";

  const FORMAT = "RAHMANI_STORE_BACKUP";
  const DB_NAME = "RahmaniStoreDB";

  function getDatabase() {
    return window.RahmaniDB.open();
  }

  async function createBackup() {
    const db = await getDatabase();

    try {
      const names = Array.from(db.objectStoreNames);
      const transaction = db.transaction(names, "readonly");

      const data = {};

      await Promise.all(names.map(name => {
        return new Promise((resolve, reject) => {
          const request = transaction
            .objectStore(name)
            .getAll();

          request.onsuccess = () => {
            data[name] = request.result;
            resolve();
          };

          request.onerror = () => reject(request.error);
        });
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

  async function downloadBackup() {
    const backup = await createBackup();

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
    link.download = "Rahmani-Store-Backup-" + date + ".json";

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function restoreBackup(file) {
    if (!file) {
      throw new Error("فایل پشتیبان انتخاب نشده است.");
    }

    const text = await file.text();
    let backup;

    try {
      backup = JSON.parse(text);
    } catch {
      throw new Error("ساختار فایل پشتیبان معتبر نیست.");
    }

    if (
      backup.format !== FORMAT ||
      backup.database !== DB_NAME ||
      !Number.isInteger(backup.databaseVersion) ||
      !Array.isArray(backup.storeNames) ||
      !backup.data ||
      typeof backup.data !== "object"
    ) {
      throw new Error("این فایل، پشتیبان معتبر فروشگاه رحمانی نیست.");
    }

    const db = await getDatabase();

    try {
      if (backup.databaseVersion !== db.version) {
        throw new Error(
          "نسخه فایل پشتیبان با نسخه فعلی برنامه سازگار نیست."
        );
      }

      const currentNames = Array.from(db.objectStoreNames).sort();
      const backupNames = [...backup.storeNames].sort();

      if (
        JSON.stringify(currentNames) !==
        JSON.stringify(backupNames)
      ) {
        throw new Error("ساختار جدول‌های فایل پشتیبان متفاوت است.");
      }

      for (const name of currentNames) {
        if (!Array.isArray(backup.data[name])) {
          throw new Error(
            "اطلاعات جدول " + name + " ناقص است."
          );
        }
      }

      return await new Promise((resolve, reject) => {
        const transaction = db.transaction(
          currentNames,
          "readwrite"
        );

        for (const name of currentNames) {
          const store = transaction.objectStore(name);

          store.clear();

          for (const record of backup.data[name]) {
            store.put(record);
          }
        }

        transaction.oncomplete = () => {
          resolve(true);
        };

        transaction.onerror = () => {
          reject(transaction.error);
        };

        transaction.onabort = () => {
          reject(
            transaction.error ||
            new Error("بازیابی اطلاعات لغو شد.")
          );
        };
      });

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
