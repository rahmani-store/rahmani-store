"use strict";

const CACHE_NAME = "rahmani-store-v10";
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
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);

  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request, { ignoreSearch: true })
      .then(cached => {
        if (cached) return cached;

        return fetch(event.request).then(response => {
          if (
            response &&
            response.status === 200 &&
            response.type === "basic"
          ) {
            const copy = response.clone();

            caches.open(CACHE_NAME).then(cache =>
              cache.put(event.request, copy)
            );
          }

          return response;
        });
      })
      .catch(async () => {
        if (event.request.mode === "navigate") {
          const offlinePage = await caches.match("./index.html");

          if (offlinePage) return offlinePage;
        }

        throw new Error(
          "این صفحه در حالت آفلاین در دسترس نیست."
        );
      })
  );
});
