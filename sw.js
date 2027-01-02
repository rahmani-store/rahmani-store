"use strict";

const CACHE_NAME = "rahmani-store-v12";
const CACHE_PREFIX = "rahmani-store-";

const FILES_TO_CACHE = [
  "./",
  "./index.html",
  "./manifest.json",
  "./db.js",
  "./backup.js",
  "./inventory.js",
  "./transactions.js",
  "./history.js"
];

// نصب نسخه جدید برنامه
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(FILES_TO_CACHE))
      .then(() => self.skipWaiting())
  );
});

// فعال‌سازی نسخه جدید و پاک‌کردن کش‌های قدیمی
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
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      try {
        const cached = await caches.match(request, {
          ignoreSearch: true
        });

        if (cached) return cached;

        const response = await fetch(request);

        if (
          response &&
          response.status === 200 &&
          response.type === "basic"
        ) {
          try {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, response.clone());
          } catch (cacheError) {
            console.warn("ذخیره در کش ناموفق بود:", cacheError);
          }
        }

        return response;

      } catch (error) {
        if (request.mode === "navigate") {
          const offlinePage = await caches.match("./index.html");

          if (offlinePage) return offlinePage;
        }

        return new Response(
          "این فایل در حالت آفلاین در دسترس نیست.",
          {
            status: 503,
            headers: {
              "Content-Type": "text/plain; charset=utf-8"
            }
          }
        );
      }
    })()
  );
});
