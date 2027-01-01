/* Rahmani Store - Purchase and Sales UI */
(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  const money = value =>
    new Intl.NumberFormat("fa-AF", {
      maximumFractionDigits: 2
    }).format(Number(value) || 0) + " افغانی";

  const number = value =>
    new Intl.NumberFormat("fa-AF", {
      maximumFractionDigits: 3
    }).format(Number(value) || 0);

  let products = [];

  function localDateValue() {
    const now = new Date();
    const offset = now.getTimezoneOffset() * 60000;

    return new Date(now.getTime() - offset)
      .toISOString()
      .slice(0, 10);
  }

  function isoDate(value) {
    if (!value) {
      throw new Error("تاریخ فاکتور را انتخاب کن.");
    }

    const date = new Date(value + "T12:00:00");

    if (Number.isNaN(date.getTime())) {
      throw new Error("تاریخ معتبر نیست.");
    }

    return date.toISOString();
  }

  function createSection() {
    const productCard = $("products")?.closest(".card");

    if (!productCard) {
      throw new Error("بخش فهرست کالاها پیدا نشد.");
    }

    const section = document.createElement("section");
    section.className = "card";
    section.id = "transactionsSection";

    section.innerHTML = `
      <h3>ثبت خرید و فروش</h3>

      <p class="notice">
        هر فاکتور می‌تواند چند کالا داشته باشد.
        موجودی و بهای تمام‌شده با روش FIFO محاسبه می‌شود.
        شماره فاکتور نیز به‌صورت خودکار تولید می‌شود.
      </p>

      <div class="actions">
        <button type="button" id="showPurchase" class="small">
          ثبت خرید
        </button>

        <button type="button" id="showSale" class="small secondary">
          ثبت فروش
        </button>
      </div>

      <div id="purchasePanel">
        <h3 style="margin-top:16px">فاکتور خرید</h3>

        <form id="purchaseForm">
          <label for="purchaseDate">تاریخ خرید</label>
          <input id="purchaseDate" type="date" required>

          <label for="purchaseInvoice">
            شماره فاکتور (اختیاری)
          </label>

          <input
            id="purchaseInvoice"
            maxlength="60"
            placeholder="خالی بگذار تا خودکار ساخته شود"
          >

          <div id="purchaseRows"></div>

          <button
            type="button"
            id="addPurchaseRow"
            class="secondary"
          >
            افزودن کالا به فاکتور
          </button>

          <label for="purchaseNote">یادداشت (اختیاری)</label>

          <input
            id="purchaseNote"
            maxlength="500"
            placeholder="توضیحات خرید"
          >

          <button type="submit" id="savePurchase">
            ثبت فاکتور خرید
          </button>

          <p id="purchaseStatus" class="status"></p>
        </form>
      </div>

      <div id="salePanel" class="hidden">
        <h3 style="margin-top:16px">فاکتور فروش</h3>

        <form id="saleForm">
          <label for="saleDate">تاریخ فروش</label>
          <input id="saleDate" type="date" required>

          <label for="saleInvoice">
            شماره فاکتور (اختیاری)
          </label>

          <input
            id="saleInvoice"
            maxlength="60"
            placeholder="خالی بگذار تا خودکار ساخته شود"
          >

          <div id="saleRows"></div>

          <button
            type="button"
            id="addSaleRow"
            class="secondary"
          >
            افزودن کالا به فاکتور
          </button>

          <label for="saleDiscount">
            تخفیف کل فاکتور (افغانی)
          </label>

          <input
            id="saleDiscount"
            type="number"
            min="0"
            step="0.01"
            value="0"
          >

          <label for="saleNote">یادداشت (اختیاری)</label>

          <input
            id="saleNote"
            maxlength="500"
            placeholder="توضیحات فروش"
          >

          <button type="submit" id="saveSale">
            ثبت فاکتور فروش
          </button>

          <p id="saleStatus" class="status"></p>
        </form>
      </div>
    `;

    productCard.insertAdjacentElement("afterend", section);

    $("purchaseDate").value = localDateValue();
    $("saleDate").value = localDateValue();
  }

  async function getProducts() {
    const db = await window.RahmaniDB.open();

    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction("products", "readonly");
        const request = tx.objectStore("products").getAll();

        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  }

  async function getInvoices(type) {
    const db = await window.RahmaniDB.open();
    const storeName = type === "purchase" ? "purchases" : "sales";

    try {
      return await new Promise((resolve, reject) => {
        if (!db.objectStoreNames.contains(storeName)) {
          reject(new Error("جدول فاکتورها در پایگاه داده پیدا نشد."));
          return;
        }

        const tx = db.transaction(storeName, "readonly");
        const request = tx.objectStore(storeName).getAll();

        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  }

  function getStoredInvoiceNumber(record) {
    return String(
      record.invoiceNumber ??
      record.invoiceNo ??
      ""
    ).trim();
  }

  async function prepareInvoiceNumber(type, date, enteredNumber) {
    const records = await getInvoices(type);

    const prefix = type === "purchase" ? "P" : "S";
    const dateCode = date.replace(/-/g, "");
    const base = `${prefix}-${dateCode}-`;

    const existing = records
      .map(getStoredInvoiceNumber)
      .filter(Boolean);

    if (enteredNumber) {
      if (existing.includes(enteredNumber)) {
        throw new Error("این شماره فاکتور قبلاً استفاده شده است.");
      }

      return enteredNumber;
    }

    let highest = 0;

    existing.forEach(invoiceNumber => {
      if (!invoiceNumber.startsWith(base)) return;

      const suffix = invoiceNumber.slice(base.length);

      if (/^\d{3,}$/.test(suffix)) {
        highest = Math.max(highest, Number(suffix));
      }
    });

    let candidate;

    do {
      highest++;
      candidate = base + String(highest).padStart(3, "0");
    } while (existing.includes(candidate));

    return candidate;
  }

  function getActiveProducts() {
    return products.filter(product => product.active !== false);
  }

  function fillSelect(select, type, selectedId = "") {
    const isPurchase = type === "purchase";

    select.innerHTML = `<option value="">انتخاب کالا</option>`;

    getActiveProducts().forEach(product => {
      const option = document.createElement("option");

      option.value = String(product.id);

      option.textContent =
        `${product.name} — موجودی: ` +
        `${number(product.stock)} ${product.unit || ""}`;

      const rawPrice = isPurchase ? product.buy : product.sell;

      if (
        rawPrice !== undefined &&
        rawPrice !== null &&
        rawPrice !== "" &&
        Number.isFinite(Number(rawPrice))
      ) {
        option.dataset.price = String(Number(rawPrice));
      }

      const stock = Number(product.stock);

      if (Number.isFinite(stock)) {
        option.dataset.stock = String(stock);
      }

      select.appendChild(option);
    });

    if (selectedId) {
      select.value = String(selectedId);
    }
  }

  function updateRowFields(type, row) {
    const isPurchase = type === "purchase";
    const select = row.querySelector("select");
    const fields = row.querySelectorAll("input");

    const quantity = fields[0];
    const price = fields[1];

    quantity.removeAttribute("max");

    const option = select.selectedOptions[0];

    if (!option || !option.value) {
      price.value = "";
      return;
    }

    const rawPrice = option.dataset.price;

    if (
      rawPrice !== undefined &&
      rawPrice !== "" &&
      Number.isFinite(Number(rawPrice))
    ) {
      price.value = String(Number(rawPrice));
    } else {
      price.value = "";
    }

    if (!isPurchase) {
      const rawStock = option.dataset.stock;

      if (
        rawStock !== undefined &&
        rawStock !== "" &&
        Number.isFinite(Number(rawStock))
      ) {
        quantity.max = String(Number(rawStock));
      }
    }
  }

  function addRow(type) {
    const isPurchase = type === "purchase";

    const container = $(
      isPurchase ? "purchaseRows" : "saleRows"
    );

    const row = document.createElement("div");
    row.className = "product";
    row.style.marginTop = "12px";

    const select = document.createElement("select");
    select.required = true;

    fillSelect(select, type);

    const quantityLabel = document.createElement("label");
    quantityLabel.textContent = "تعداد / مقدار";

    const quantity = document.createElement("input");
    quantity.type = "number";
    quantity.min = "0.000001";
    quantity.step = "any";
    quantity.required = true;
    quantity.placeholder = "تعداد";

    const priceLabel = document.createElement("label");

    priceLabel.textContent = isPurchase
      ? "قیمت خرید هر واحد (افغانی)"
      : "قیمت فروش هر واحد (افغانی)";

    const price = document.createElement("input");
    price.type = "number";
    price.min = "0";
    price.step = "any";
    price.required = true;
    price.placeholder = "قیمت هر واحد";

    select.addEventListener("change", () => {
      updateRowFields(type, row);
    });

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "danger small";
    remove.style.marginTop = "8px";
    remove.textContent = "حذف این ردیف";

    remove.addEventListener("click", () => row.remove());

    row.append(
      select,
      quantityLabel,
      quantity,
      priceLabel,
      price,
      remove
    );

    container.appendChild(row);
  }

  async function refreshProductRows() {
    products = await getProducts();

    const refreshContainer = (container, type) => {
      Array.from(container.children).forEach(row => {
        const select = row.querySelector("select");
        const fields = row.querySelectorAll("input");

        const previousId = select.value;
        const previousQuantity = fields[0].value;
        const previousPrice = fields[1].value;

        fillSelect(select, type, previousId);

        if (select.value) {
          updateRowFields(type, row);
          fields[0].value = previousQuantity;

          if (previousPrice !== "") {
            fields[1].value = previousPrice;
          }
        } else {
          fields[0].value = previousQuantity;
          fields[1].value = "";
          fields[0].removeAttribute("max");
        }
      });
    };

    refreshContainer($("purchaseRows"), "purchase");
    refreshContainer($("saleRows"), "sale");
  }

  function readRows(type) {
    const container = $(
      type === "purchase" ? "purchaseRows" : "saleRows"
    );

    const rows = Array.from(container.children);

    if (!rows.length) {
      throw new Error("حداقل یک کالا به فاکتور اضافه کن.");
    }

    const seen = new Set();

    return rows.map((row, index) => {
      const fields = row.querySelectorAll("select, input");

      const productId = Number(fields[0].value);
      const quantity = Number(fields[1].value);
      const price = Number(fields[2].value);

      if (!Number.isInteger(productId) || productId <= 0) {
        throw new Error(`کالای ردیف ${index + 1} را انتخاب کن.`);
      }

      if (seen.has(productId)) {
        throw new Error(
          "یک کالا را دوبار در یک فاکتور وارد نکن؛ آن را در یک ردیف جمع کن."
        );
      }

      seen.add(productId);

      if (!Number.isFinite(quantity) || quantity <= 0) {
        throw new Error(`مقدار ردیف ${index + 1} معتبر نیست.`);
      }

      if (!Number.isFinite(price) || price < 0) {
        throw new Error(`قیمت ردیف ${index + 1} معتبر نیست.`);
      }

      return type === "purchase"
        ? { productId, quantity, unitCost: price }
        : { productId, quantity, unitPrice: price };
    });
  }

  function setStatus(type, message, isError = false) {
    const target = $(type + "Status");

    target.textContent = message;
    target.style.color = isError ? "#b42318" : "#087e70";
  }

  async function submitInvoice(type, event) {
    event.preventDefault();

    const isPurchase = type === "purchase";

    const form = $(
      isPurchase ? "purchaseForm" : "saleForm"
    );

    const button = $(
      isPurchase ? "savePurchase" : "saveSale"
    );

    const dateValue = $(
      isPurchase ? "purchaseDate" : "saleDate"
    ).value;

    const enteredNumber = $(
      isPurchase ? "purchaseInvoice" : "saleInvoice"
    ).value.trim();

    const discount = isPurchase
      ? 0
      : Number($("saleDiscount").value || 0);

    const note = $(
      isPurchase ? "purchaseNote" : "saleNote"
    ).value.trim();

    if (!Number.isFinite(discount) || discount < 0) {
      setStatus(type, "مقدار تخفیف معتبر نیست.", true);
      return;
    }

    button.disabled = true;
    setStatus(type, "در حال بررسی و ثبت فاکتور...");

    try {
      if (!window.RahmaniInventory) {
        throw new Error("موتور FIFO بارگذاری نشده است.");
      }

      await refreshProductRows();

      const date = isoDate(dateValue);
      const items = readRows(type);

      if (!isPurchase) {
        const subtotal = items.reduce(
          (sum, item) => sum + item.quantity * item.unitPrice,
          0
        );

        if (discount > subtotal) {
          throw new Error(
            "تخفیف نمی‌تواند از مبلغ کل فروش بیشتر باشد."
          );
        }
      }

      const invoiceNumber = await prepareInvoiceNumber(
        type,
        dateValue,
        enteredNumber
      );

      const input = {
        date,
        invoiceNumber,
        discount,
        note,
        items
      };

      const result = isPurchase
        ? await window.RahmaniInventory.createPurchase(input)
        : await window.RahmaniInventory.createSale(input);

      const internalId =
        result.id ?? result.purchaseId ?? result.saleId ?? "نامشخص";

      let message =
        `${isPurchase ? "فاکتور خرید" : "فاکتور فروش"} ثبت شد. ` +
        `شماره فاکتور: ${invoiceNumber}؛ ` +
        `شماره داخلی: ${internalId}؛ ` +
        `مبلغ نهایی: ${money(result.total)}.`;

      if (!isPurchase) {
        message +=
          ` بهای تمام‌شده FIFO: ${money(result.costTotal)}؛` +
          ` سود ناخالص: ${money(result.grossProfit)}.`;
      }

      form.reset();

      $(isPurchase ? "purchaseDate" : "saleDate").value =
        localDateValue();

      if (!isPurchase) {
        $("saleDiscount").value = "0";
      }

      $(isPurchase ? "purchaseRows" : "saleRows").innerHTML = "";

      try {
        await refreshProductRows();
        addRow(type);

        if (typeof window.render === "function") {
          await window.render();
        }

        if (
          window.RahmaniHistory &&
          typeof window.RahmaniHistory.refresh === "function"
        ) {
          await window.RahmaniHistory.refresh();
        }
      } catch (refreshError) {
        console.error("خطا در تازه‌سازی پس از ثبت:", refreshError);

        message +=
          " فاکتور ثبت شده است، اما تازه‌سازی صفحه کامل نشد. " +
          "صفحه را دوباره بارگذاری کن.";
      }

      setStatus(type, message);

    } catch (error) {
      console.error(error);

      setStatus(
        type,
        "فاکتور ثبت نشد: " +
        (error.message || "خطای ناشناخته"),
        true
      );
    } finally {
      button.disabled = false;
    }
  }

  async function runButtonAction(action) {
    try {
      await action();
    } catch (error) {
      console.error(error);
      alert(
        "عملیات انجام نشد: " +
        (error.message || "خطای ناشناخته")
      );
    }
  }

  async function init() {
    if (!window.RahmaniDB || !window.RahmaniInventory) {
      throw new Error(
        "فایل‌های پایگاه داده یا موتور FIFO بارگذاری نشده‌اند."
      );
    }

    createSection();

    products = await getProducts();

    addRow("purchase");
    addRow("sale");

    $("showPurchase").addEventListener("click", () => {
      runButtonAction(async () => {
        await refreshProductRows();

        $("purchasePanel").classList.remove("hidden");
        $("salePanel").classList.add("hidden");

        $("showPurchase").className = "small";
        $("showSale").className = "small secondary";
      });
    });

    $("showSale").addEventListener("click", () => {
      runButtonAction(async () => {
        await refreshProductRows();

        $("salePanel").classList.remove("hidden");
        $("purchasePanel").classList.add("hidden");

        $("showSale").className = "small";
        $("showPurchase").className = "small secondary";
      });
    });

    $("addPurchaseRow").addEventListener("click", () => {
      runButtonAction(async () => {
        await refreshProductRows();
        addRow("purchase");
      });
    });

    $("addSaleRow").addEventListener("click", () => {
      runButtonAction(async () => {
        await refreshProductRows();
        addRow("sale");
      });
    });

    $("purchaseForm").addEventListener("submit", event => {
      submitInvoice("purchase", event);
    });

    $("saleForm").addEventListener("submit", event => {
      submitInvoice("sale", event);
    });
  }

  function showInitError(error) {
    console.error(error);

    alert(
      "بخش خرید و فروش بارگذاری نشد: " +
      (error.message || "خطای ناشناخته")
    );
  }

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      () => init().catch(showInitError),
      { once: true }
    );
  } else {
    init().catch(showInitError);
  }
})();
