/* Rahmani Store - FIFO Inventory Engine */

(() => {
  "use strict";

  const EPSILON = 0.000001;

  function openDB() {
    if (!window.RahmaniDB || typeof window.RahmaniDB.open !== "function") {
      throw new Error("موتور پایگاه داده RahmaniDB پیدا نشد.");
    }
    return window.RahmaniDB.open();
  }

  function requestResult(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(
        request.error || new Error("خطا در درخواست پایگاه داده.")
      );
    });
  }

  function transactionDone(transaction) {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(
        transaction.error || new Error("تراکنش لغو شد.")
      );
      transaction.onerror = () => {};
    });
  }

  function roundQuantity(value) {
    return Math.round((value + Number.EPSILON) * 1000000) / 1000000;
  }

  function roundMoney(value) {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  function toCents(value) {
    return Math.round(roundMoney(value) * 100);
  }

  function fromCents(value) {
    return value / 100;
  }

  function validNumber(value, label, allowZero = false) {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0 || (!allowZero && number <= 0)) {
      throw new Error(`${label} معتبر نیست.`);
    }
    return number;
  }

  function normalizeDate(value) {
    const date = value ? new Date(value) : new Date();
    if (Number.isNaN(date.getTime())) {
      throw new Error("تاریخ واردشده معتبر نیست.");
    }
    return date.toISOString();
  }

  function compareDates(a, b) {
    const dateA = String(a.purchaseDate || a.date || a.createdAt || "");
    const dateB = String(b.purchaseDate || b.date || b.createdAt || "");
    if (dateA < dateB) return -1;
    if (dateA > dateB) return 1;
    return Number(a.id || 0) - Number(b.id || 0);
  }

  function requireIndex(transaction, storeName, indexName) {
    const store = transaction.objectStore(storeName);
    if (!store.indexNames.contains(indexName)) {
      throw new Error(`نمایه ${indexName} در جدول ${storeName} موجود نیست. ساختار db.js را بررسی کن.`);
    }
    return store.index(indexName);
  }

  async function runTransaction(storeNames, work) {
    const db = await openDB();
    let transaction;
    let done;

    try {
      for (const name of storeNames) {
        if (!db.objectStoreNames.contains(name)) {
          throw new Error(`جدول مورد نیاز ${name} در پایگاه داده موجود نیست.`);
        }
      }

      transaction = db.transaction(storeNames, "readwrite");
      done = transactionDone(transaction);
      const result = await work(transaction);
      await done;
      return result;

    } catch (error) {
      if (transaction) {
        try {
          transaction.abort();
        } catch (_) {}
      }
      if (done) {
        try {
          await done;
        } catch (_) {}
      }
      throw error;

    } finally {
      db.close();
    }
  }

  async function runRead(storeName, work) {
    const db = await openDB();
    let transaction;
    let done;

    try {
      if (!db.objectStoreNames.contains(storeName)) {
        throw new Error(`جدول ${storeName} موجود نیست.`);
      }

      transaction = db.transaction([storeName], "readonly");
      done = transactionDone(transaction);
      const result = await work(transaction);
      await done;
      return result;

    } catch (error) {
      if (done) {
        try {
          await done;
        } catch (_) {}
      }
      throw error;

    } finally {
      db.close();
    }
  }

  function normalizeItems(items, priceField) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error("فاکتور باید دست‌کم یک کالا داشته باشد.");
    }

    const seen = new Set();

    return items.map((item, index) => {
      const productId = Number(item.productId);

      if (!Number.isInteger(productId) || productId <= 0) {
        throw new Error(`شناسه کالای ردیف ${index + 1} معتبر نیست.`);
      }

      if (seen.has(productId)) {
        throw new Error("یک کالا را در یک فاکتور دوبار وارد نکن؛ مقدار آن را در همان ردیف جمع کن.");
      }

      seen.add(productId);

      const quantity = roundQuantity(validNumber(item.quantity, "تعداد"));
      const price = Number(item[priceField] ?? item.price);

      if (!Number.isFinite(price) || price < 0) {
        throw new Error(`قیمت ردیف ${index + 1} معتبر نیست.`);
      }

      return {
        productId,
        quantity,
        price: Math.round((price + Number.EPSILON) * 10000) / 10000
      };
    });
  }

  function normalizeInvoiceNumber(input) {
    const value = input.invoiceNo ?? input.invoiceNumber ?? "";
    const invoiceNo = String(value).trim();
    return invoiceNo || null;
  }

  async function addAudit(transaction, action, entityType, entityId, details) {
    const store = transaction.objectStore("auditLog");

    await requestResult(store.add({
      action,
      entityType,
      entityId,
      details: details || {},
      date: new Date().toISOString()
    }));
  }

  async function ensureOpeningLot(
    product, productId, lotsStore, movementsStore, date
  ) {
    const lotsIndex = lotsStore.index("productId");
    const existingLots = await requestResult(lotsIndex.getAll(productId));

    const productStock = roundQuantity(Number(product.stock || 0));

    if (!Number.isFinite(productStock) || productStock < 0) {
      throw new Error(`موجودی کالای «${product.name || productId}» معتبر نیست.`);
    }

    const lotStock = roundQuantity(existingLots.reduce(
      (sum, lot) => sum + Number(lot.remainingQuantity || 0), 0
    ));

    if (lotStock > productStock + EPSILON) {
      throw new Error(
        `موجودی محموله‌های کالای «${product.name || productId}» از موجودی ثبت‌شده بیشتر است. ابتدا مغایرت موجودی را بررسی کن.`
      );
    }

    if (productStock > lotStock + EPSILON) {
      const missingQuantity = roundQuantity(productStock - lotStock);
      const unitCost = Number(product.buy || 0);

      if (!Number.isFinite(unitCost) || unitCost < 0) {
        throw new Error(`بهای تمام‌شده افتتاحیه کالای «${product.name || productId}» معتبر نیست.`);
      }

      const openingDate = normalizeDate(product.createdAt || date);

      const openingLot = {
        productId,
        purchaseId: null,
        purchaseItemId: null,
        sourceType: "opening",
        sourceId: null,
        purchaseDate: openingDate,
        originalQuantity: missingQuantity,
        remainingQuantity: missingQuantity,
        unitCost,
        totalCost: roundMoney(missingQuantity * unitCost),
        createdAt: new Date().toISOString()
      };

      const lotId = await requestResult(lotsStore.add(openingLot));
      openingLot.id = lotId;

      await requestResult(movementsStore.add({
        productId,
        movementType: "in",
        sourceType: "opening",
        sourceId: lotId,
        quantity: missingQuantity,
        unitCost,
        totalCost: openingLot.totalCost,
        date: openingDate,
        note: "ثبت محموله افتتاحیه برای موجودی قبلی"
      }));

      existingLots.push(openingLot);
    }

    existingLots.sort(compareDates);
    return existingLots;
  }

  async function createPurchase(input) {
    if (!input || typeof input !== "object") {
      throw new Error("اطلاعات فاکتور خرید معتبر نیست.");
    }

    const items = normalizeItems(input.items, "unitCost");
    const date = normalizeDate(input.date);
    const invoiceNo = normalizeInvoiceNumber(input);

    const storeNames = [
      "products", "purchases", "purchaseItems", "lots",
      "stockMovements", "auditLog"
    ];

    return runTransaction(storeNames, async transaction => {
      const productsStore = transaction.objectStore("products");
      const purchasesStore = transaction.objectStore("purchases");
      const purchaseItemsStore = transaction.objectStore("purchaseItems");
      const lotsStore = transaction.objectStore("lots");
      const movementsStore = transaction.objectStore("stockMovements");

      requireIndex(transaction, "lots", "productId");

      let subtotal = 0;
      const prepared = [];

      for (const item of items) {
        const product = await requestResult(productsStore.get(item.productId));

        if (!product) {
          throw new Error(`کالای با شناسه ${item.productId} پیدا نشد.`);
        }

        const productLots = await ensureOpeningLot(
          product, item.productId, lotsStore, movementsStore, date
        );

        const lineTotal = roundMoney(item.quantity * item.price);
        subtotal = roundMoney(subtotal + lineTotal);
        prepared.push({ ...item, product, productLots, lineTotal });
      }

      const discount = roundMoney(validNumber(input.discount || 0, "تخفیف", true));

      if (discount > subtotal) {
        throw new Error("تخفیف خرید نمی‌تواند از جمع فاکتور بیشتر باشد.");
      }

      const total = roundMoney(subtotal - discount);

      const purchaseId = await requestResult(purchasesStore.add({
        invoiceNo,
        invoiceNumber: invoiceNo,
        partyId: input.partyId ? Number(input.partyId) : null,
        date,
        subtotal,
        discount,
        total,
        note: input.note || "",
        createdAt: new Date().toISOString()
      }));

      for (const item of prepared) {
        const purchaseItemId = await requestResult(purchaseItemsStore.add({
          purchaseId,
          productId: item.productId,
          quantity: item.quantity,
          unitCost: item.price,
          lineTotal: item.lineTotal,
          date
        }));

        const lot = {
          productId: item.productId,
          purchaseId,
          purchaseItemId,
          sourceType: "purchase",
          sourceId: purchaseId,
          purchaseDate: date,
          originalQuantity: item.quantity,
          remainingQuantity: item.quantity,
          unitCost: item.price,
          totalCost: item.lineTotal,
          createdAt: new Date().toISOString()
        };

        const lotId = await requestResult(lotsStore.add(lot));
        const product = item.product;

        product.stock = roundQuantity(Number(product.stock || 0) + item.quantity);
        product.buy = item.price;
        product.updatedAt = new Date().toISOString();

        await requestResult(productsStore.put(product));

        await requestResult(movementsStore.add({
          productId: item.productId,
          movementType: "in",
          sourceType: "purchase",
          sourceId: purchaseId,
          lotId,
          quantity: item.quantity,
          unitCost: item.price,
          totalCost: item.lineTotal,
          date
        }));
      }

      await addAudit(transaction, "create", "purchase", purchaseId, {
        invoiceNo,
        subtotal,
        discount,
        total,
        itemCount: prepared.length
      });

      return { purchaseId, subtotal, discount, total, invoiceNo };
    });
  }
    function allocateDiscount(items, discount, subtotal) {
    const allocations = items.map(() => 0);
    const discountCents = toCents(discount);
    const subtotalCents = toCents(subtotal);

    if (discountCents === 0) return allocations;

    if (subtotalCents <= 0 || discountCents > subtotalCents) {
      throw new Error("تخفیف فاکتور معتبر نیست.");
    }

    const rows = items
      .map((item, index) => ({
        index,
        lineCents: toCents(item.lineTotal)
      }))
      .filter(row => row.lineCents > 0)
      .map(row => {
        const exact = discountCents * row.lineCents / subtotalCents;
        const base = Math.floor(exact);

        return {
          ...row,
          cents: Math.min(base, row.lineCents),
          remainder: exact - base
        };
      });

    let used = 0;

    for (const row of rows) {
      allocations[row.index] = row.cents;
      used += row.cents;
    }

    let remaining = discountCents - used;

    rows.sort((a, b) =>
      b.remainder - a.remainder || a.index - b.index
    );

    while (remaining > 0) {
      let progressed = false;

      for (const row of rows) {
        if (remaining === 0) break;

        if (allocations[row.index] < row.lineCents) {
          allocations[row.index] += 1;
          remaining -= 1;
          progressed = true;
        }
      }

      if (!progressed) {
        throw new Error("تخصیص تخفیف به ردیف‌های فاکتور ممکن نشد.");
      }
    }

    return allocations.map(fromCents);
  }

  async function createSale(input) {
    if (!input || typeof input !== "object") {
      throw new Error("اطلاعات فاکتور فروش معتبر نیست.");
    }

    const items = normalizeItems(input.items, "unitPrice");
    const date = normalizeDate(input.date);
    const invoiceNo = normalizeInvoiceNumber(input);

    const storeNames = [
      "products", "sales", "saleItems", "lots",
      "stockMovements", "auditLog"
    ];

    return runTransaction(storeNames, async transaction => {
      const productsStore = transaction.objectStore("products");
      const salesStore = transaction.objectStore("sales");
      const saleItemsStore = transaction.objectStore("saleItems");
      const lotsStore = transaction.objectStore("lots");
      const movementsStore = transaction.objectStore("stockMovements");

      requireIndex(transaction, "lots", "productId");

      const prepared = [];
      let subtotal = 0;

      for (const item of items) {
        const product = await requestResult(productsStore.get(item.productId));

        if (!product) {
          throw new Error(`کالای با شناسه ${item.productId} پیدا نشد.`);
        }

        if (product.active === false) {
          throw new Error(`کالای «${product.name || item.productId}» غیرفعال است.`);
        }

        const productStock = roundQuantity(Number(product.stock || 0));

        if (item.quantity > productStock + EPSILON) {
          throw new Error(`موجودی کالای «${product.name || item.productId}» کافی نیست.`);
        }

        const productLots = await ensureOpeningLot(
          product, item.productId, lotsStore, movementsStore, date
        );

        const lineTotal = roundMoney(item.quantity * item.price);
        subtotal = roundMoney(subtotal + lineTotal);

        prepared.push({
          ...item,
          product,
          productLots,
          lineTotal,
          allocations: [],
          itemCost: 0
        });
      }

      const discount = roundMoney(validNumber(input.discount || 0, "تخفیف", true));

      if (discount > subtotal) {
        throw new Error("تخفیف فروش نمی‌تواند از جمع فاکتور بیشتر باشد.");
      }

      const discountAllocations = allocateDiscount(prepared, discount, subtotal);
      const total = roundMoney(subtotal - discount);

      let costTotal = 0;
      const saleMovementIds = [];

      for (const item of prepared) {
        let remainingToSell = item.quantity;
        item.productLots.sort(compareDates);

        for (const lot of item.productLots) {
          if (remainingToSell <= EPSILON) break;

          const available = roundQuantity(Number(lot.remainingQuantity || 0));
          if (available <= EPSILON) continue;

          const taken = roundQuantity(Math.min(available, remainingToSell));
          const allocationCost = roundMoney(taken * Number(lot.unitCost || 0));

          lot.remainingQuantity = roundQuantity(available - taken);
          if (lot.remainingQuantity < EPSILON) lot.remainingQuantity = 0;

          await requestResult(lotsStore.put(lot));

          item.allocations.push({
            lotId: lot.id,
            quantity: taken,
            unitCost: Number(lot.unitCost || 0),
            totalCost: allocationCost
          });

          item.itemCost = roundMoney(item.itemCost + allocationCost);
          remainingToSell = roundQuantity(remainingToSell - taken);

          const movementId = await requestResult(movementsStore.add({
            productId: item.productId,
            movementType: "out",
            sourceType: "sale",
            sourceId: null,
            lotId: lot.id,
            quantity: taken,
            unitCost: Number(lot.unitCost || 0),
            totalCost: allocationCost,
            date
          }));

          saleMovementIds.push(movementId);
        }

        if (remainingToSell > EPSILON) {
          throw new Error(`محموله کافی برای کالای «${item.product.name || item.productId}» وجود ندارد.`);
        }

        item.product.stock = roundQuantity(
          Number(item.product.stock || 0) - item.quantity
        );

        if (item.product.stock < EPSILON) item.product.stock = 0;

        item.product.updatedAt = new Date().toISOString();
        await requestResult(productsStore.put(item.product));

        costTotal = roundMoney(costTotal + item.itemCost);
      }

      const saleId = await requestResult(salesStore.add({
        invoiceNo,
        invoiceNumber: invoiceNo,
        partyId: input.partyId ? Number(input.partyId) : null,
        date,
        subtotal,
        discount,
        total,
        costTotal,
        grossProfit: roundMoney(total - costTotal),
        note: input.note || "",
        createdAt: new Date().toISOString()
      }));

      for (let index = 0; index < prepared.length; index += 1) {
        const item = prepared[index];
        const allocatedDiscount = discountAllocations[index];
        const netTotal = roundMoney(item.lineTotal - allocatedDiscount);

        await requestResult(saleItemsStore.add({
          saleId,
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: item.price,
          lineTotal: item.lineTotal,
          allocatedDiscount,
          netTotal,
          itemCost: item.itemCost,
          grossProfit: roundMoney(netTotal - item.itemCost),
          lotAllocations: item.allocations,
          date
        }));
      }

      for (const movementId of saleMovementIds) {
        const movement = await requestResult(movementsStore.get(movementId));

        if (movement) {
          movement.sourceId = saleId;
          await requestResult(movementsStore.put(movement));
        }
      }

      await addAudit(transaction, "create", "sale", saleId, {
        invoiceNo,
        subtotal,
        discount,
        total,
        costTotal,
        grossProfit: roundMoney(total - costTotal),
        itemCount: prepared.length
      });

      return {
        saleId,
        subtotal,
        discount,
        total,
        costTotal,
        grossProfit: roundMoney(total - costTotal),
        invoiceNo
      };
    });
  }

  async function getProductLots(productId) {
    const id = Number(productId);

    if (!Number.isInteger(id) || id <= 0) {
      throw new Error("شناسه کالا معتبر نیست.");
    }

    return runRead("lots", async transaction => {
      const index = requireIndex(transaction, "lots", "productId");
      const lots = await requestResult(index.getAll(id));
      return lots.sort(compareDates);
    });
  }

  async function getProductMovements(productId) {
    const id = Number(productId);

    if (!Number.isInteger(id) || id <= 0) {
      throw new Error("شناسه کالا معتبر نیست.");
    }

    return runRead("stockMovements", async transaction => {
      const index = requireIndex(transaction, "stockMovements", "productId");
      const movements = await requestResult(index.getAll(id));

      return movements.sort((a, b) => {
        const dateA = String(a.date || "");
        const dateB = String(b.date || "");

        if (dateA < dateB) return -1;
        if (dateA > dateB) return 1;

        return Number(a.id || 0) - Number(b.id || 0);
      });
    });
  }

  window.RahmaniInventory = {
    createPurchase,
    createSale,
    getProductLots,
    getProductMovements
  };
})();
