/* Rahmani Store - Encrypted Backup and Restore */

(() => {
  "use strict";

  const FORMAT = "RAHMANI_STORE_ENCRYPTED_BACKUP";
  const LEGACY_FORMAT = "RAHMANI_STORE_BACKUP";
  const DB_NAME = "RahmaniStoreDB";

  const PBKDF2_ITERATIONS = 310000;
  const MIN_PASSWORD_LENGTH = 8;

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
        format: LEGACY_FORMAT,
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

  function askPassword(message) {
    const password = window.prompt(message);

    if (password === null) {
      throw new Error("عملیات توسط کاربر لغو شد.");
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new Error(
        "رمز عبور باید حداقل ۸ کاراکتر داشته باشد."
      );
    }

    return password;
  }

  function askNewPassword() {
    const password = askPassword(
      "برای رمزگذاری نسخه پشتیبان، یک رمز عبور حداقل ۸ کاراکتری وارد کن:"
    );

    const confirmation = window.prompt(
      "برای اطمینان، همان رمز عبور را دوباره وارد کن:"
    );

    if (confirmation === null) {
      throw new Error("عملیات توسط کاربر لغو شد.");
    }

    if (password !== confirmation) {
      throw new Error("دو رمز عبور یکسان نیستند.");
    }

    return password;
  }

  async function deriveKey(password, salt) {
    const encoder = new TextEncoder();

    const passwordKey = await crypto.subtle.importKey(
      "raw",
      encoder.encode(password),
      "PBKDF2",
      false,
      ["deriveKey"]
    );

    return crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt,
        iterations: PBKDF2_ITERATIONS,
        hash: "SHA-256"
      },
      passwordKey,
      {
        name: "AES-GCM",
        length: 256
      },
      false,
      ["encrypt", "decrypt"]
    );
  }

  function toBase64(bytes) {
    let binary = "";

    for (const byte of bytes) {
      binary += String.fromCharCode(byte);
    }

    return btoa(binary);
  }

  function fromBase64(value) {
    if (typeof value !== "string") {
      throw new Error("اطلاعات رمزگذاری‌شده معتبر نیست.");
    }

    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);

    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    return bytes;
  }

  async function encryptBackup(backup, password) {
    if (!crypto.subtle) {
      throw new Error(
        "امکانات رمزگذاری در این مرورگر در دسترس نیست."
      );
    }

    const salt = crypto.getRandomValues(
      new Uint8Array(16)
    );

    const iv = crypto.getRandomValues(
      new Uint8Array(12)
    );

    const key = await deriveKey(password, salt);

    const plainText = new TextEncoder().encode(
      JSON.stringify(backup)
    );

    const encrypted = await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv
      },
      key,
      plainText
    );

    return {
      format: FORMAT,
      encryption: "AES-GCM",
      keyDerivation: "PBKDF2-SHA256",
      iterations: PBKDF2_ITERATIONS,
      salt: toBase64(salt),
      iv: toBase64(iv),
      encryptedData: toBase64(
        new Uint8Array(encrypted)
      ),
      createdAt: new Date().toISOString()
    };
  }

  async function decryptBackup(envelope, password) {
    if (!crypto.subtle) {
      throw new Error(
        "امکانات رمزگذاری در این مرورگر در دسترس نیست."
      );
    }

    if (
      !envelope ||
      envelope.format !== FORMAT ||
      envelope.encryption !== "AES-GCM" ||
      envelope.keyDerivation !== "PBKDF2-SHA256" ||
      envelope.iterations !== PBKDF2_ITERATIONS ||
      typeof envelope.salt !== "string" ||
      typeof envelope.iv !== "string" ||
      typeof envelope.encryptedData !== "string"
    ) {
      throw new Error(
        "ساختار فایل رمزگذاری‌شده معتبر نیست."
      );
    }

    try {
      const salt = fromBase64(envelope.salt);
      const iv = fromBase64(envelope.iv);
      const encryptedData = fromBase64(
        envelope.encryptedData
      );

      if (salt.length !== 16 || iv.length !== 12) {
        throw new Error("اطلاعات رمزگذاری معتبر نیست.");
      }

      const key = await deriveKey(password, salt);

      const decrypted = await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv
        },
        key,
        encryptedData
      );

      const text = new TextDecoder().decode(decrypted);

      return JSON.parse(text);

    } catch {
      throw new Error(
        "رمز عبور اشتباه است یا فایل پشتیبان آسیب دیده است."
      );
    }
  }

  function downloadEncryptedFile(envelope, prefix) {
    const blob = new Blob(
      [JSON.stringify(envelope)],
      { type: "application/octet-stream" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    const date = new Date()
      .toISOString()
      .replace(/[:.]/g, "-");

    link.href = url;
    link.download = prefix + date + ".enc";

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function downloadBackup() {
    const password = askNewPassword();

    const backup = await createBackup();

    const encrypted = await encryptBackup(
      backup,
      password
    );

    downloadEncryptedFile(
      encrypted,
      "Rahmani-Store-Encrypted-Backup-"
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
      backup.format !== LEGACY_FORMAT ||
      backup.database !== DB_NAME ||
      !Number.isInteger(backup.databaseVersion) ||
      !Array.isArray(backup.storeNames) ||
      !backup.data ||
      typeof backup.data !== "object" ||
      Array.isArray(backup.data)
    ) {
      throw new Error(
        "ساختار فایل پشتیبان معتبر نیست."
      );
    }

    if (backup.databaseVersion !== db.version) {
      throw new Error(
        "نسخه فایل پشتیبان با نسخه فعلی برنامه سازگار نیست."
      );
    }

    const currentNames = Array.from(
      db.objectStoreNames
    ).sort();

    const backupNames = [...backup.storeNames].sort();

    if (
      new Set(backup.storeNames).size !== backup.storeNames.length ||
      JSON.stringify(currentNames) !==
      JSON.stringify(backupNames)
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

      const store = db.transaction(
        name,
        "readonly"
      ).objectStore(name);

      const keyPath = store.keyPath;
      const autoIncrement = store.autoIncrement;

      for (const record of records) {
        if (
          !record ||
          typeof record !== "object" ||
          Array.isArray(record)
        ) {
          throw new Error(
            "ساختار یکی از رکوردهای جدول «" +
            name + "» معتبر نیست."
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
                  "شناسه یک رکورد در جدول «" +
                  name + "» ناقص است."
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

    const password = askPassword(
      "برای بازیابی، رمز عبور فایل را وارد کن. برای فایل‌های قدیمی JSON نیز یک رمز وارد کن تا نسخه ایمنی با آن رمزگذاری شود:"
    );

    let fileData;

    try {
      fileData = JSON.parse(await file.text());
    } catch {
      throw new Error(
        "خواندن فایل ناموفق بود یا ساختار JSON معتبر نیست."
      );
    }

    let backup;

    if (fileData && fileData.format === FORMAT) {
      backup = await decryptBackup(
        fileData,
        password
      );

    } else if (
      fileData &&
      fileData.format === LEGACY_FORMAT
    ) {
      // پشتیبانی از نسخه‌های قدیمی JSON
      backup = fileData;

    } else {
      throw new Error(
        "این فایل، پشتیبان معتبر فروشگاه رحمانی نیست."
      );
    }

    const db = await getDatabase();

    try {
      validateBackup(backup, db);

      // تهیه نسخه ایمنی از اطلاعات فعلی
      const safetyBackup = await createBackup();

      const encryptedSafetyBackup = await encryptBackup(
        safetyBackup,
        password
      );

      downloadEncryptedFile(
        encryptedSafetyBackup,
        "Rahmani-Store-Before-Restore-"
      );

      // بازیابی همه جدول‌ها در یک تراکنش
      await new Promise((resolve, reject) => {
        let transaction;

        try {
          const names = Array.from(
            db.objectStoreNames
          );

          transaction = db.transaction(
            names,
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

          for (const name of names) {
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
