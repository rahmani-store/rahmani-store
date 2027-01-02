/* Rahmani Store - History, Profit and Expenses */

(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  let invoices = [];
  let products = [];
  let productMap = new Map();
  let expenses = [];
  let currentFilter = "all";

  const money = value =>
    new Intl.NumberFormat("fa-AF", {
      maximumFractionDigits: 2
    }).format(Number(value) || 0) + " افغانی";

  const number = value =>
    new Intl.NumberFormat("fa-AF", {
      maximumFractionDigits: 3
    }).format(Number(value) || 0);

  function toTime(value) {
    const time = new Date(value || 0).getTime();
    return Number.isNaN(time) ? 0 : time;
  }

  function dateText(value) {
    if (!value) return "—";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "—";

    return new Intl.DateTimeFormat("fa-AF", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(date);
  }

  function todayValue() {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
  }

  function invoiceNumber(record) {
    return String(
      record.invoiceNo ??
      record.invoiceNumber ??
      "بدون شماره"
    );
  }

  function readAll(store) {
    return new Promise((resolve, reject) => {
      const request = store.getAll();

      request.onsuccess = () =>
        resolve(request.result || []);

      request.onerror = () =>
        reject(request.error);
    });
  }

  async function loadData() {
    const db = await window.RahmaniDB.open();

    try {
      const names = [
        "purchases",
        "purchaseItems",
        "sales",
        "saleItems",
        "products",
        "expenses"
      ];

      for (const name of names) {
        if (!db.objectStoreNames.contains(name)) {
          throw new Error(`جدول ${name} پیدا نشد.`);
        }
      }

      return await new Promise((resolve, reject) => {
        const tx = db.transaction(names, "readonly");

        const requests = [
          readAll(tx.objectStore("purchases")),
          readAll(tx.objectStore("purchaseItems")),
          readAll(tx.objectStore("sales")),
          readAll(tx.objectStore("saleItems")),
          readAll(tx.objectStore("products")),
          readAll(tx.objectStore("expenses"))
        ];

        let results;
        let requestError = null;

        Promise.all(requests)
          .then(value => {
            results = value;
          })
          .catch(error => {
            requestError = error;
          });

        tx.oncomplete = () => {
          if (requestError) {
            reject(requestError);
          } else if (results) {
            resolve(results);
          } else {
            reject(new Error("دریافت اطلاعات کامل نشد."));
          }
        };

        tx.onerror = () =>
          reject(tx.error || new Error("خطا در خواندن اطلاعات."));

        tx.onabort = () =>
          reject(tx.error || new Error("خواندن اطلاعات لغو شد."));
      });

    } finally {
      db.close();
    }
  }

  function createSection() {
    if ($("historySection")) return;

    const transactionSection = $("transactionsSection");

    if (!transactionSection) {
      throw new Error("بخش خرید و فروش پیدا نشد.");
    }

    const section = document.createElement("section");

    section.className = "card";
    section.id = "historySection";

    section.innerHTML = `
      <h3>گزارش مالی و تاریخچه</h3>

      <div id="profitSummary"
           style="background:#eaf3f5;border-radius:12px;padding:14px;margin-bottom:14px">

        <div style="font-size:13px;color:#536a75;margin-bottom:8px">
          مجموع سود ناخالص
        </div>

        <strong id="totalGrossProfit"
                style="display:block;font-size:21px;color:#087e70">
          ۰ افغانی
        </strong>

        <div style="font-size:13px;color:#536a75;margin-top:12px">
          مجموع مصارف
        </div>

        <strong id="totalExpenses"
                style="display:block;font-size:18px;color:#b45309">
          ۰ افغانی
        </strong>

        <div style="font-size:13px;color:#536a75;margin-top:12px">
          سود خالص پس از مصارف ثبت‌شده
        </div>

        <strong id="netProfit"
                style="display:block;font-size:21px;color:#087e70">
          ۰ افغانی
        </strong>
      </div>

      <div id="profitChart"
           style="border:1px solid #e0e8eb;border-radius:12px;padding:13px;margin-bottom:18px">

        <h3 style="font-size:15px;margin-bottom:12px">
          نمودار سود ناخالص فاکتورهای فروش
        </h3>

        <div id="profitChartBody"></div>
      </div>

      <div id="expenseSection"
           style="border:1px solid #e0e8eb;border-radius:12px;padding:13px;margin-bottom:18px">

        <h3>ثبت مصارف فروشگاه</h3>

        <form id="expenseForm">

          <label for="expenseDate">تاریخ مصرف</label>
          <input id="expenseDate" type="date" required>

          <label for="expenseCategory">نوع مصرف</label>
          <select id="expenseCategory" required>
            <option value="">انتخاب نوع مصرف</option>
            <option value="کرایه">کرایه</option>
            <option value="انتقال">انتقال و باربری</option>
            <option value="برق">برق</option>
            <option value="آب">آب</option>
            <option value="معاش">معاش کارمند</option>
            <option value="تعمیرات">تعمیرات</option>
            <option value="بسته‌بندی">بسته‌بندی</option>
            <option value="سایر">سایر مصارف</option>
          </select>

          <label for="expenseAmount">مبلغ مصرف (افغانی)</label>
          <input id="expenseAmount"
                 type="number"
                 min="0.01"
                 step="0.01"
                 required
                 placeholder="مبلغ را وارد کنید">

          <label for="expenseNote">توضیحات</label>
          <input id="expenseNote"
                 type="text"
                 maxlength="250"
                 placeholder="توضیح اختیاری">

          <button type="submit">ثبت مصرف</button>
        </form>

        <p id="expenseStatus" class="status"></p>

        <h3>فهرست مصارف</h3>
        <div id="expenseList"></div>
      </div>

      <h3>تاریخچه فاکتورها</h3>

      <input id="historySearch"
             type="search"
             placeholder="جست‌وجوی شماره فاکتور یا نام کالا...">

      <div class="actions">
        <button type="button" id="historyAll" class="small">
          همه
        </button>

        <button type="button"
                id="historyPurchases"
                class="small secondary">
          خریدها
        </button>

        <button type="button"
                id="historySales"
                class="small secondary">
          فروش‌ها
        </button>
      </div>

      <p id="historyStatus" class="status"></p>
      <div id="historyList"></div>
    `;

    transactionSection.insertAdjacentElement("afterend", section);

    $("expenseDate").value = todayValue();
  }

  function getProductName(productId) {
    const product = productMap.get(Number(productId));

    return product
      ? product.name
      : `کالای شماره ${productId}`;
  }

  function makeElement(tag, className, text) {
    const element = document.createElement(tag);

    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;

    return element;
  }

  function getItems(invoice) {
    return invoice.items || [];
  }

  function getInvoiceProfit(invoice) {
    if (
      invoice.grossProfit !== undefined &&
      invoice.grossProfit !== null
    ) {
      return Number(invoice.grossProfit) || 0;
    }

    return getItems(invoice).reduce(
      (sum, item) =>
        sum + (Number(item.grossProfit) || 0),
      0
    );
  }

  function getTotalGrossProfit() {
    return invoices
      .filter(invoice => invoice.type === "sale")
      .reduce(
        (sum, invoice) => sum + getInvoiceProfit(invoice),
        0
      );
  }

  function getTotalExpenses() {
    return expenses.reduce(
      (sum, expense) =>
        sum + (Number(expense.amount) || 0),
      0
    );
  }

  function renderProfitSummary() {
    const gross = getTotalGrossProfit();
    const expenseTotal = getTotalExpenses();
    const net = gross - expenseTotal;

    $("totalGrossProfit").textContent = money(gross);
    $("totalExpenses").textContent = money(expenseTotal);
    $("netProfit").textContent = money(net);

    $("totalGrossProfit").style.color =
      gross < 0 ? "#b42318" : "#087e70";

    $("netProfit").style.color =
      net < 0 ? "#b42318" : "#087e70";
  }

  function renderProfitChart() {
    const chartBody = $("profitChartBody");

    if (!chartBody) return;

    const sales = invoices.filter(
      invoice => invoice.type === "sale"
    );

    chartBody.innerHTML = "";

    if (!sales.length) {
      chartBody.appendChild(
        makeElement(
          "p",
          "empty",
          "هنوز فاکتور فروشی ثبت نشده است."
        )
      );

      return;
    }

    const sortedSales = [...sales].sort(
      (a, b) =>
        toTime(a.date || a.createdAt) -
        toTime(b.date || b.createdAt)
    );

    const maxProfit = Math.max(
      ...sortedSales.map(invoice =>
        Math.max(0, getInvoiceProfit(invoice))
      ),
      0
    );

    sortedSales.forEach(invoice => {
      const profit = getInvoiceProfit(invoice);
      const row = document.createElement("div");

      row.style.marginBottom = "15px";

      const heading = document.createElement("div");

      heading.style.display = "flex";
      heading.style.justifyContent = "space-between";
      heading.style.gap = "8px";
      heading.style.flexWrap = "wrap";
      heading.style.fontSize = "12px";
      heading.style.marginBottom = "6px";

      const invoiceLabel = makeElement(
        "strong",
        "",
        invoiceNumber(invoice)
      );

      const profitLabel = makeElement(
        "span",
        "",
        money(profit)
      );

      profitLabel.style.color =
        profit < 0 ? "#b42318" : "#087e70";

      profitLabel.style.fontWeight = "bold";

      heading.append(invoiceLabel, profitLabel);

      const track = document.createElement("div");

      track.style.width = "100%";
      track.style.height = "13px";
      track.style.background = "#eaf0f2";
      track.style.borderRadius = "20px";
      track.style.overflow = "hidden";

      const bar = document.createElement("div");

      const percentage = maxProfit > 0
        ? Math.max(0, profit) / maxProfit * 100
        : 0;

      bar.style.width = percentage + "%";
      bar.style.height = "100%";
      bar.style.background =
        profit < 0 ? "#b42318" : "#087e70";
      bar.style.borderRadius = "20px";
      bar.style.minWidth = profit > 0 ? "3px" : "0";

      track.appendChild(bar);

      const date = makeElement(
        "div",
        "",
        dateText(invoice.date || invoice.createdAt)
      );

      date.style.fontSize = "11px";
      date.style.color = "#70838b";
      date.style.marginTop = "5px";

      row.append(heading, track, date);
      chartBody.appendChild(row);
    });
  }
    function renderDetails(invoice, container) {
    const items = getItems(invoice);

    if (!items.length) {
      container.appendChild(
        makeElement("p", "empty", "اقلام این فاکتور ثبت نشده است.")
      );
      return;
    }

    items.forEach(item => {
      const row = makeElement("div", "product");

      const name = makeElement(
        "strong",
        "",
        getProductName(item.productId)
      );

      const unitPrice =
        invoice.type === "purchase"
          ? item.unitCost ?? item.price
          : item.unitPrice ?? item.price;

      const lineTotal =
        item.total ??
        item.netTotal ??
        item.lineTotal ??
        Number(item.quantity) * Number(unitPrice || 0);

      const info = makeElement(
        "p",
        "",
        `مقدار: ${number(item.quantity)} | قیمت واحد: ${money(unitPrice)} | مبلغ خالص: ${money(lineTotal)}`
      );

      row.append(name, info);

      if (invoice.type === "sale") {
        const itemCost =
          item.costOfGoods ??
          item.itemCost ??
          0;

        row.append(
          makeElement(
            "p",
            "",
            `بهای تمام‌شده: ${money(itemCost)} | سود: ${money(item.grossProfit)}`
          )
        );
      }

      container.appendChild(row);
    });
  }

  function renderInvoices() {
    const list = $("historyList");

    if (!list) return;

    const query = $("historySearch")
      .value
      .trim()
      .toLowerCase();

    list.innerHTML = "";

    const filtered = invoices.filter(invoice => {
      if (
        currentFilter !== "all" &&
        invoice.type !== currentFilter
      ) {
        return false;
      }

      if (!query) return true;

      const searchable = [
        invoiceNumber(invoice),
        invoice.note || "",
        ...getItems(invoice).map(item =>
          getProductName(item.productId)
        )
      ].join(" ").toLowerCase();

      return searchable.includes(query);
    });

    if (!filtered.length) {
      list.appendChild(
        makeElement("p", "empty", "فاکتوری پیدا نشد.")
      );
      return;
    }

    filtered.forEach(invoice => {
      const card = makeElement("div", "product");
      const heading = makeElement("div", "product-top");

      const title = makeElement(
        "strong",
        "",
        `${invoice.type === "purchase" ? "خرید" : "فروش"} — ${invoiceNumber(invoice)}`
      );

      const date = makeElement(
        "span",
        "",
        dateText(invoice.date || invoice.createdAt)
      );

      heading.append(title, date);

      const total = makeElement(
        "p",
        "",
        `مبلغ فاکتور: ${money(invoice.total)}`
      );

      const detailsButton = makeElement(
        "button",
        "small secondary",
        "مشاهده جزئیات"
      );

      detailsButton.type = "button";

      const details = makeElement("div", "hidden");

      detailsButton.addEventListener("click", () => {
        const hidden = details.classList.toggle("hidden");

        detailsButton.textContent = hidden
          ? "مشاهده جزئیات"
          : "بستن جزئیات";
      });

      renderDetails(invoice, details);

      if (invoice.type === "sale") {
        details.append(
          makeElement(
            "p",
            "",
            `بهای تمام‌شده کل: ${money(invoice.costTotal)}`
          ),
          makeElement(
            "p",
            "",
            `سود ناخالص: ${money(getInvoiceProfit(invoice))}`
          )
        );
      }

      if (Number(invoice.discount || 0) > 0) {
        details.appendChild(
          makeElement(
            "p",
            "",
            `تخفیف: ${money(invoice.discount)}`
          )
        );
      }

      if (invoice.note) {
        details.appendChild(
          makeElement("p", "", `یادداشت: ${invoice.note}`)
        );
      }

      card.append(heading, total, detailsButton, details);
      list.appendChild(card);
    });
  }

  function renderExpenses() {
    const list = $("expenseList");

    if (!list) return;

    list.innerHTML = "";

    const sorted = [...expenses].sort(
      (a, b) =>
        toTime(b.date || b.createdAt) -
        toTime(a.date || a.createdAt)
    );

    if (!sorted.length) {
      list.appendChild(
        makeElement("p", "empty", "هنوز مصرفی ثبت نشده است.")
      );
      return;
    }

    sorted.forEach(expense => {
      const card = makeElement("div", "product");
      const heading = makeElement("div", "product-top");

      heading.append(
        makeElement(
          "strong",
          "",
          expense.category || "مصرف دیگر"
        ),
        makeElement(
          "span",
          "",
          dateText(expense.date || expense.createdAt)
        )
      );

      card.append(
        heading,
        makeElement(
          "p",
          "",
          `مبلغ: ${money(expense.amount)}`
        )
      );

      if (expense.note) {
        card.appendChild(
          makeElement("p", "", `توضیحات: ${expense.note}`)
        );
      }

      list.appendChild(card);
    });
  }

  async function saveExpense(event) {
    event.preventDefault();

    const status = $("expenseStatus");
    const button = $("expenseForm").querySelector(
      'button[type="submit"]'
    );

    const date = $("expenseDate").value;
    const category = $("expenseCategory").value;
    const amount = Number($("expenseAmount").value);
    const note = $("expenseNote").value.trim();

    if (
      !date ||
      !category ||
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      status.style.color = "#b42318";
      status.textContent =
        "تاریخ، نوع مصرف و مبلغ معتبر را وارد کنید.";
      return;
    }

    button.disabled = true;
    status.style.color = "#536a75";
    status.textContent = "در حال ثبت مصرف...";

    let db;

    try {
      db = await window.RahmaniDB.open();

      if (!db.objectStoreNames.contains("expenses")) {
        throw new Error("جدول مصارف پیدا نشد.");
      }

      await new Promise((resolve, reject) => {
        const tx = db.transaction("expenses", "readwrite");
        const store = tx.objectStore("expenses");

        store.add({
          date: `${date}T12:00:00`,
          category,
          amount,
          note,
          createdAt: new Date().toISOString()
        });

        tx.oncomplete = resolve;

        tx.onerror = () =>
          reject(tx.error || new Error("ثبت مصرف ناموفق بود."));

        tx.onabort = () =>
          reject(tx.error || new Error("ثبت مصرف لغو شد."));
      });

      $("expenseForm").reset();
      $("expenseDate").value = todayValue();

      await refresh();

      status.style.color = "#087e70";
      status.textContent = "مصرف با موفقیت ثبت شد.";

    } catch (error) {
      console.error(error);

      status.style.color = "#b42318";
      status.textContent =
        "خطا در ثبت مصرف: " +
        (error.message || "خطای ناشناخته");

    } finally {
      if (db) db.close();
      button.disabled = false;
    }
  }

  async function refresh() {
    const status = $("historyStatus");

    if (status) {
      status.textContent = "در حال دریافت اطلاعات...";
    }

    const [
      purchases,
      purchaseItems,
      sales,
      saleItems,
      productRecords,
      expenseRecords
    ] = await loadData();

    products = productRecords;

    productMap = new Map(
      products.map(product => [
        Number(product.id),
        product
      ])
    );

    expenses = expenseRecords;

    invoices = [
      ...purchases.map(record => ({
        ...record,
        type: "purchase",
        items: purchaseItems.filter(
          item =>
            Number(item.purchaseId) === Number(record.id)
        )
      })),

      ...sales.map(record => ({
        ...record,
        type: "sale",
        items: saleItems.filter(
          item =>
            Number(item.saleId) === Number(record.id)
        )
      }))
    ];

    invoices.sort(
      (a, b) =>
        toTime(b.date || b.createdAt) -
        toTime(a.date || a.createdAt)
    );

    if (status) {
      status.textContent =
        `تعداد فاکتورها: ${number(invoices.length)}`;
    }

    renderProfitSummary();
    renderProfitChart();
    renderExpenses();
    renderInvoices();
  }

  function setFilter(filter) {
    currentFilter = filter;

    $("historyAll").className =
      filter === "all"
        ? "small"
        : "small secondary";

    $("historyPurchases").className =
      filter === "purchase"
        ? "small"
        : "small secondary";

    $("historySales").className =
      filter === "sale"
        ? "small"
        : "small secondary";

    renderInvoices();
  }

  async function init() {
    createSection();

    $("historySearch").addEventListener(
      "input",
      renderInvoices
    );

    $("historyAll").addEventListener(
      "click",
      () => setFilter("all")
    );

    $("historyPurchases").addEventListener(
      "click",
      () => setFilter("purchase")
    );

    $("historySales").addEventListener(
      "click",
      () => setFilter("sale")
    );

    $("expenseForm").addEventListener(
      "submit",
      saveExpense
    );

    await refresh();
  }

  function showError(error) {
    console.error(error);

    const status = $("historyStatus");

    if (status) {
      status.textContent =
        "خطا در دریافت اطلاعات: " +
        (error.message || "خطای ناشناخته");
    }
  }

  window.RahmaniHistory = {
    refresh
  };

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      () => init().catch(showError),
      { once: true }
    );
  } else {
    init().catch(showError);
  }

})();
