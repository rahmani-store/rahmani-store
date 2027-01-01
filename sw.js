const CACHE_NAME = "rahmani-store-v7";
const CACHE_PREFIX = "rahmani-store-";

const FILES_TO_CACHE = [
  "./",
  "./index.html",
  "./manifest.json",
  "./db.js",
  "./backup.js",
  "./inventory.js",
  "./transactions.js"
];

// نصب نسخه جدید برنامه
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(FILES_TO_CACHE))
      .then(() => self.skipWaiting())
  );
});

// فعال‌سازی نسخه جدید و پاک‌کردن کش قدیمی
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys =>
        Promise.all(
          keys
            .filter(key =>
              key.startsWith(CACHE_PREFIX) &&
              key !== CACHE_NAME
            )
            .map(key => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

// مدیریت درخواست‌ها و پشتیبانی آفلاین
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);

  if (url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      try {
        // جست‌وجوی فایل در کش، بدون توجه به پارامترهای URL
        const cached = await caches.match(
          event.request,
          { ignoreSearch: true }
        );

        if (cached) return cached;

        // دریافت فایل از اینترنت
        const response = await fetch(event.request);

        // فقط پاسخ عادی و موفق همین دامنه ذخیره شود
        if (
          response &&
          response.status === 200 &&
          response.type === "basic"
        ) {
          const copy = response.clone();

          const cache = await caches.open(CACHE_NAME);

          await cache.put(event.request, copy);
        }

        return response;

      } catch (error) {
        // اگر صفحه آفلاین درخواست شد، نسخه ذخیره‌شده را باز کن
        if (event.request.mode === "navigate") {
          const offlinePage = await caches.match("./index.html");

          if (offlinePage) return offlinePage;
        }

        throw error;
      }
    })()
  );
});
