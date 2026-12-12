"use strict";

// ---------- Настройка ----------

const CATEGORIES = {
  shooting: "Съёмка",
  editing: "Монтаж",
  design: "Дизайн",
  smm: "Ведение страницы"
};

const app = document.getElementById("app");
const nav = document.getElementById("nav");
const toastEl = document.getElementById("toast");

const configured =
  window.CONFIG &&
  !window.CONFIG.SUPABASE_URL.includes("YOUR-") &&
  !window.CONFIG.SUPABASE_PUBLISHABLE_KEY.includes("YOUR-");

const db = configured
  ? window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_PUBLISHABLE_KEY)
  : null;

let me = null; // { id, email, name, role } или null, если не вошли
let view = "feed";
let filter = "all";

// ---------- Вспомогательные функции ----------

// Создаёт элемент. Текст вставляется как текст, а не как HTML, поэтому ввод пользователей безопасен.
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

// Иконки: контуры нарисованы в коде, никакого HTML из строк не вставляется.
const ICONS = {
  camera: ["M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z", "circle:12,13,4"],
  film: ["M3 11h18v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z", "M3 11l-.5-3.2 17.7-3.4.6 3.2z", "M7 7.6l2 3.2M12 6.6l2 3.2M17 5.6l2 3.2"],
  pen: ["M4 20l1-4L16 5l3 3L8 19z", "M14 7l3 3"],
  phone: ["M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z", "M10 18h4", "M12 14l-2.2-2.2a1.6 1.6 0 0 1 2.2-2.3 1.6 1.6 0 0 1 2.2 2.3z"],
  all: ["M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"],
  menu: ["M4 7h16M4 12h16M4 17h16"],
  close: ["M6 6l12 12M18 6L6 18"],
  plus: ["M12 5v14M5 12h14"],
  user: ["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M4 21a8 8 0 0 1 16 0"],
  list: ["M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"],
  send: ["M21 3L10 14M21 3l-7 18-4-7-7-4z"],
  logout: ["M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5", "M15 8l4 4-4 4M19 12H9"],
  login: ["M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5", "M9 8l-4 4 4 4M5 12h10"]
};
const CAT_ICONS = { all: "all", shooting: "camera", editing: "film", design: "pen", smm: "phone" };

function icon(name, size = 20) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", size);
  svg.setAttribute("height", size);
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.7");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("ico");
  for (const part of ICONS[name] || []) {
    if (part.startsWith("circle:")) {
      const [cx, cy, r] = part.slice(7).split(",");
      const c = document.createElementNS(NS, "circle");
      c.setAttribute("cx", cx);
      c.setAttribute("cy", cy);
      c.setAttribute("r", r);
      svg.append(c);
    } else {
      const p = document.createElementNS(NS, "path");
      p.setAttribute("d", part);
      svg.append(p);
    }
  }
  return svg;
}

let toastTimer;
function toast(text) {
  toastEl.textContent = text;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 3200);
}

const money = (n) => new Intl.NumberFormat("ru-RU").format(n) + " ₽";
const dateFmt = (s) => new Date(s).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });

function friendlyError(error) {
  if (!error) return "";
  if (error.code === "23505") return "Вы уже откликались на этот заказ.";
  if (error.code === "42501") return "Недостаточно прав для этого действия.";
  if (/Invalid login credentials/i.test(error.message)) return "Неверная почта или пароль.";
  if (/already registered/i.test(error.message)) return "Эта почта уже зарегистрирована. Войдите.";
  if (/Password should be/i.test(error.message)) return "Пароль слишком короткий: нужно минимум 6 символов.";
  if (/Failed to fetch|NetworkError/i.test(error.message)) return "Нет связи с сервером. Проверьте интернет.";
  return error.message;
}

function loading() {
  app.replaceChildren(h("p", { class: "muted" }, "Загрузка…"));
}

// ---------- Вход и профиль ----------

async function loadMe() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) {
    me = null;
    return;
  }
  const { data } = await db
    .from("profiles")
    .select("name, role")
    .eq("id", session.user.id)
    .maybeSingle();
  me = {
    id: session.user.id,
    email: session.user.email,
    name: data?.name ?? "",
    role: data?.role ?? null
  };
}

function go(next) {
  view = next;
  render();
}

let menuOpen = false;

function setMenu(open) {
  menuOpen = open;
  const panel = document.getElementById("menu-panel");
  const btn = document.getElementById("menu-btn");
  if (!panel || !btn) return;
  panel.hidden = !open;
  btn.setAttribute("aria-expanded", String(open));
  btn.replaceChildren(icon(open ? "close" : "menu", 22));
}

document.addEventListener("click", (e) => {
  if (menuOpen && !e.composedPath().includes(nav)) setMenu(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && menuOpen) setMenu(false);
});

function renderNav() {
  const item = (iconName, label, target, extra = {}) =>
    h("button", {
      class: "menu-item" + (view === target ? " active" : ""),
      onclick: () => { setMenu(false); go(target); },
      ...extra
    }, icon(iconName, 18), h("span", {}, label));

  const items = [item("all", "Заказы", "feed")];
  if (me?.role === "customer") {
    items.push(
      item("plus", "Новый заказ", "new"),
      item("list", "Мои заказы", "myOrders")
    );
  }
  if (me?.role === "performer") {
    items.push(item("send", "Мои отклики", "myBids"));
  }
  if (me) {
    items.push(h("button", { class: "menu-item", onclick: () => { setMenu(false); signOut(); } },
      icon("logout", 18), h("span", {}, "Выйти")));
  } else {
    items.push(item("login", "Войти", "auth"));
  }

  const head = me
    ? h("div", { class: "menu-head" },
        icon("user", 18),
        h("div", {},
          h("b", {}, me.name || me.email),
          h("span", { class: "muted" }, me.role === "customer" ? "Заказчик" : me.role === "performer" ? "Исполнитель" : "")))
    : null;

  const panel = h("div", { class: "menu-panel", id: "menu-panel", hidden: true }, head, ...items);
  const burger = h("button", {
    class: "burger", id: "menu-btn", type: "button",
    "aria-label": "Меню", "aria-expanded": "false", "aria-controls": "menu-panel",
    onclick: () => setMenu(!menuOpen)
  }, icon("menu", 22));

  const kids = [];
  if (!me) kids.push(h("button", { class: "primary", onclick: () => go("auth") }, "Войти"));
  kids.push(burger, panel);
  menuOpen = false;
  nav.replaceChildren(...kids);
}

async function signOut() {
  await db.auth.signOut();
  me = null;
  go("feed");
}

function render() {
  renderNav();
  if (!configured) return renderSetupNotice();
  const needsLogin = ["new", "myOrders", "myBids"];
  if (needsLogin.includes(view) && !me) view = "auth";
  if (view === "new" && me?.role !== "customer") view = "feed";
  if (view === "myOrders" && me?.role !== "customer") view = "feed";
  if (view === "myBids" && me?.role !== "performer") view = "feed";
  app.classList.toggle("wide", view === "feed");
  ({
    feed: renderFeed,
    auth: renderAuth,
    new: renderNewOrder,
    myOrders: renderMyOrders,
    myBids: renderMyBids
  })[view]();
}

function renderSetupNotice() {
  app.replaceChildren(
    h("div", { class: "card" },
      h("h1", {}, "Сервис ещё не подключён к базе"),
      h("p", {}, "Откройте файл config.js и впишите Project URL и Publishable key из Supabase (Connect). Подробности в README.md.")
    )
  );
}

// ---------- Вход / регистрация ----------

function renderAuth() {
  let mode = "login";
  const box = h("div");

  function draw() {
    const err = h("p", { class: "error" });
    const isSignup = mode === "signup";

    const form = h("form", {
      onsubmit: async (e) => {
        e.preventDefault();
        err.textContent = "";
        const f = new FormData(e.target);
        const submit = e.target.querySelector("button.primary");
        submit.disabled = true;

        let result;
        if (isSignup) {
          result = await db.auth.signUp({
            email: f.get("email").trim(),
            password: f.get("password"),
            options: { data: { name: f.get("name").trim(), role: f.get("role") } }
          });
        } else {
          result = await db.auth.signInWithPassword({
            email: f.get("email").trim(),
            password: f.get("password")
          });
        }
        submit.disabled = false;

        if (result.error) {
          err.textContent = friendlyError(result.error);
          return;
        }
        if (isSignup && !result.data.session) {
          err.textContent = "";
          box.replaceChildren(
            h("div", { class: "card" },
              h("h2", {}, "Проверьте почту"),
              h("p", {}, "Мы отправили письмо со ссылкой подтверждения. После подтверждения вернитесь и войдите.")
            )
          );
          return;
        }
        await loadMe();
        toast("Добро пожаловать!");
        go(me?.role === "customer" ? "myOrders" : "feed");
      }
    },
      isSignup && h("label", {}, "Как к вам обращаться",
        h("input", { name: "name", required: true, minlength: 2, maxlength: 60, autocomplete: "name" })),
      isSignup && h("label", {}, "Вы здесь как",
        h("select", { name: "role" },
          h("option", { value: "customer" }, "Заказчик — ищу исполнителя"),
          h("option", { value: "performer" }, "Исполнитель — ищу заказы")
        )),
      h("label", {}, "Почта",
        h("input", { name: "email", type: "email", required: true, autocomplete: "email" })),
      h("label", {}, "Пароль (минимум 6 символов)",
        h("input", { name: "password", type: "password", required: true, minlength: 6,
          autocomplete: isSignup ? "new-password" : "current-password" })),
      err,
      h("button", { class: "primary", type: "submit" }, isSignup ? "Зарегистрироваться" : "Войти")
    );

    box.replaceChildren(
      h("h1", {}, isSignup ? "Регистрация" : "Вход"),
      h("div", { class: "card" }, form),
      h("p", { class: "muted" },
        isSignup ? "Уже есть аккаунт? " : "Нет аккаунта? ",
        h("button", { type: "button", onclick: () => { mode = isSignup ? "login" : "signup"; draw(); } },
          isSignup ? "Войти" : "Зарегистрироваться")
      )
    );
  }

  draw();
  app.replaceChildren(box);
}

// ---------- Лента заказов ----------

function stat(value, label) {
  return h("div", { class: "stat" },
    h("b", {}, value),
    h("span", { class: "muted" }, label)
  );
}

function sidebarLeft(all) {
  const count = (key) => (key === "all" ? all.length : all.filter((o) => o.category === key).length);
  const items = { all: "Все заказы", ...CATEGORIES };
  return h("aside", { class: "side side-left" },
    h("h2", {}, "Категории"),
    h("div", { class: "cats" },
      Object.entries(items).map(([key, label]) =>
        h("button", {
          class: "cat" + (filter === key ? " active" : ""),
          onclick: () => { filter = key; renderFeed(); }
        },
          h("span", { class: "cat-name" }, icon(CAT_ICONS[key], 18), label),
          h("span", { class: "count" }, count(key))
        ))
    )
  );
}

function sidebarRight(all, members) {
  const total = all.reduce((sum, o) => sum + o.budget, 0);
  return h("aside", { class: "side side-right" },
    h("div", { class: "card" },
      h("h2", {}, "Как это работает"),
      h("ol", { class: "steps" },
        h("li", {}, h("b", {}, "Опубликуйте заказ"), " — съёмка, монтаж, дизайн или ведение страницы."),
        h("li", {}, h("b", {}, "Получите отклики"), " — исполнители назовут цену и оставят контакт."),
        h("li", {}, h("b", {}, "Выберите исполнителя"), " и договоритесь с ним напрямую.")
      )
    ),
    h("div", { class: "card" },
      h("h2", {}, "Сервис в цифрах"),
      h("div", { class: "stats" },
        stat(all.length, "открытых заказов"),
        stat(money(total), "общий бюджет заказов"),
        stat(members ?? "—", "участников")
      )
    )
  );
}

async function renderFeed() {
  loading();
  const [ordersRes, membersRes] = await Promise.all([
    db
      .from("orders")
      .select("id, customer_id, category, title, description, budget, deadline, created_at, profiles(name)")
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(100),
    db.from("profiles").select("id", { count: "exact", head: true })
  ]);
  if (view !== "feed") return;

  const { data, error } = ordersRes;
  const all = data || [];
  const shown = filter === "all" ? all : all.filter((o) => o.category === filter);

  const hero = h("section", { class: "hero" },
    h("div", { class: "hero-text" },
      h("span", { class: "eyebrow" }, "Медиа-биржа Грозного"),
      h("h1", {}, "Найди медийщика или возьми заказ"),
      h("p", { class: "muted" }, "Съёмка, монтаж, дизайн и ведение страниц. Заказчики публикуют задачу, исполнители откликаются со своей ценой."),
      !me && h("button", { class: "primary", onclick: () => go("auth") }, "Войти или зарегистрироваться"),
      me?.role === "customer" && h("button", { class: "primary", onclick: () => go("new") }, "+ Новый заказ")
    ),
    h("div", { class: "hero-art", "aria-hidden": "true" },
      h("div", { class: "art-main" }, icon("camera", 84)),
      h("div", { class: "art-chip c1" }, icon("film", 26)),
      h("div", { class: "art-chip c2" }, icon("pen", 26)),
      h("div", { class: "art-chip c3" }, icon("phone", 26))
    )
  );

  const main = h("div", { class: "feed-main" },
    hero,
    h("h2", { class: "section-title" }, filter === "all" ? "Свежие заказы" : CATEGORIES[filter])
  );

  if (error) {
    main.append(h("p", { class: "error" }, friendlyError(error)));
  } else if (!shown.length) {
    main.append(h("p", { class: "empty" }, "Пока нет открытых заказов в этой категории."));
  } else {
    main.append(h("div", { class: "orders-grid" }, shown.map((o) => orderCard(o))));
  }

  app.replaceChildren(
    h("div", { class: "layout" }, sidebarLeft(all), main, sidebarRight(all, membersRes.count))
  );
}

function orderCard(o) {
  const card = h("div", { class: "card" },
    h("span", { class: "badge" }, icon(CAT_ICONS[o.category], 14), CATEGORIES[o.category]),
    h("h3", {}, o.title),
    h("p", {}, o.description),
    h("div", { class: "meta" },
      h("span", {}, "Бюджет: ", h("b", {}, money(o.budget))),
      o.deadline && h("span", {}, "Срок: ", h("b", {}, dateFmt(o.deadline))),
      h("span", {}, "Заказчик: ", o.profiles?.name || "—"),
      h("span", {}, dateFmt(o.created_at))
    )
  );

  const slot = h("div");
  card.append(slot);

  if (!me) {
    slot.append(h("p", { class: "muted" }, "Чтобы откликнуться, войдите как исполнитель."));
  } else if (me.id === o.customer_id) {
    slot.append(h("p", { class: "muted" }, "Это ваш заказ. Отклики смотрите в «Мои заказы»."));
  } else if (me.role === "performer") {
    const open = h("button", { class: "primary" }, "Откликнуться");
    open.addEventListener("click", () => {
      open.remove();
      slot.append(bidForm(o));
    });
    slot.append(open);
  }
  return card;
}

function bidForm(order) {
  const err = h("p", { class: "error" });
  return h("form", {
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = "";
      const f = new FormData(e.target);
      const btn = e.target.querySelector("button.primary");
      btn.disabled = true;
      const { error } = await db.from("bids").insert({
        order_id: order.id,
        performer_id: me.id,
        price: Number(f.get("price")),
        contact: f.get("contact").trim(),
        message: f.get("message").trim()
      });
      btn.disabled = false;
      if (error) {
        err.textContent = friendlyError(error);
        return;
      }
      toast("Отклик отправлен");
      go("myBids");
    }
  },
    h("div", { class: "row" },
      h("label", {}, "Ваша цена, ₽",
        h("input", { name: "price", type: "number", min: 1, step: 1, required: true, inputmode: "numeric" })),
      h("label", {}, "Как с вами связаться",
        h("input", { name: "contact", required: true, minlength: 3, maxlength: 100, placeholder: "Телефон или @telegram" }))
    ),
    h("label", {}, "Сообщение заказчику",
      h("textarea", { name: "message", required: true, minlength: 5, maxlength: 1000,
        placeholder: "Чем занимались раньше, сроки, что входит в цену" })),
    err,
    h("button", { class: "primary", type: "submit" }, "Отправить отклик")
  );
}

// ---------- Новый заказ ----------

function renderNewOrder() {
  const err = h("p", { class: "error" });
  const form = h("form", {
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = "";
      const f = new FormData(e.target);
      const btn = e.target.querySelector("button.primary");
      btn.disabled = true;
      const { error } = await db.from("orders").insert({
        customer_id: me.id,
        category: f.get("category"),
        title: f.get("title").trim(),
        description: f.get("description").trim(),
        budget: Number(f.get("budget")),
        deadline: f.get("deadline") || null
      });
      btn.disabled = false;
      if (error) {
        err.textContent = friendlyError(error);
        return;
      }
      toast("Заказ опубликован");
      go("myOrders");
    }
  },
    h("label", {}, "Категория",
      h("select", { name: "category" },
        Object.entries(CATEGORIES).map(([k, v]) => h("option", { value: k }, v)))),
    h("label", {}, "Коротко, что нужно сделать",
      h("input", { name: "title", required: true, minlength: 5, maxlength: 100,
        placeholder: "Например: смонтировать ролик для кофейни" })),
    h("label", {}, "Подробности",
      h("textarea", { name: "description", required: true, minlength: 10, maxlength: 2000,
        placeholder: "Что есть на входе, что должно получиться, пожелания" })),
    h("div", { class: "row" },
      h("label", {}, "Бюджет, ₽",
        h("input", { name: "budget", type: "number", min: 0, step: 100, required: true, inputmode: "numeric" })),
      h("label", {}, "Срок (необязательно)",
        h("input", { name: "deadline", type: "date" }))
    ),
    err,
    h("button", { class: "primary", type: "submit" }, "Опубликовать заказ")
  );
  app.replaceChildren(h("h1", {}, "Новый заказ"), h("div", { class: "card" }, form));
}

// ---------- Мои заказы (заказчик) ----------

async function renderMyOrders() {
  loading();
  const { data, error } = await db
    .from("orders")
    .select("id, category, title, description, budget, deadline, status, created_at, bids(id, price, message, contact, created_at, profiles(name))")
    .eq("customer_id", me.id)
    .order("created_at", { ascending: false });
  if (view !== "myOrders") return;

  const children = [
    h("h1", {}, "Мои заказы"),
    h("p", {}, h("button", { class: "primary", onclick: () => go("new") }, "+ Новый заказ"))
  ];

  if (error) {
    children.push(h("p", { class: "error" }, friendlyError(error)));
  } else if (!data.length) {
    children.push(h("p", { class: "empty" }, "Вы ещё не публиковали заказы."));
  } else {
    data.forEach((o) => {
      const bids = [...o.bids].sort((a, b) => a.price - b.price);
      const card = h("div", { class: "card" },
        h("span", { class: o.status === "open" ? "badge" : "badge closed" },
          o.status === "open" ? CATEGORIES[o.category] : CATEGORIES[o.category] + " · закрыт"),
        h("h3", {}, o.title),
        h("div", { class: "meta" },
          h("span", {}, "Бюджет: ", h("b", {}, money(o.budget))),
          o.deadline && h("span", {}, "Срок: ", h("b", {}, dateFmt(o.deadline)))
        ),
        h("h2", {}, `Отклики (${bids.length})`)
      );
      if (!bids.length) card.append(h("p", { class: "muted" }, "Пока никто не откликнулся."));
      bids.forEach((b) =>
        card.append(h("div", { class: "bid" },
          h("div", { class: "meta" },
            h("span", {}, h("b", {}, b.profiles?.name || "Исполнитель")),
            h("span", {}, "Цена: ", h("b", {}, money(b.price))),
            h("span", {}, "Связь: ", h("b", {}, b.contact))
          ),
          h("p", {}, b.message)
        )));
      if (o.status === "open") {
        card.append(h("p", {},
          h("button", { class: "danger", onclick: () => closeOrder(o.id) }, "Закрыть заказ")));
      }
      children.push(card);
    });
  }
  app.replaceChildren(...children.filter(Boolean));
}

async function closeOrder(id) {
  if (!confirm("Закрыть заказ? Он пропадёт из ленты.")) return;
  const { error } = await db.from("orders").update({ status: "closed" }).eq("id", id);
  if (error) return toast(friendlyError(error));
  toast("Заказ закрыт");
  renderMyOrders();
}

// ---------- Мои отклики (исполнитель) ----------

async function renderMyBids() {
  loading();
  const { data, error } = await db
    .from("bids")
    .select("id, price, message, contact, created_at, orders(title, category, status)")
    .eq("performer_id", me.id)
    .order("created_at", { ascending: false });
  if (view !== "myBids") return;

  const children = [h("h1", {}, "Мои отклики")];

  if (error) {
    children.push(h("p", { class: "error" }, friendlyError(error)));
  } else if (!data.length) {
    children.push(
      h("p", { class: "empty" }, "Вы ещё не откликались."),
      h("p", {}, h("button", { class: "primary", onclick: () => go("feed") }, "Смотреть заказы"))
    );
  } else {
    data.forEach((b) =>
      children.push(h("div", { class: "card" },
        h("span", { class: b.orders?.status === "open" ? "badge" : "badge closed" },
          (CATEGORIES[b.orders?.category] || "Заказ") + (b.orders?.status === "closed" ? " · закрыт" : "")),
        h("h3", {}, b.orders?.title || "Заказ"),
        h("div", { class: "meta" },
          h("span", {}, "Ваша цена: ", h("b", {}, money(b.price))),
          h("span", {}, dateFmt(b.created_at))
        ),
        h("p", {}, b.message),
        h("button", { class: "danger", onclick: () => withdrawBid(b.id) }, "Отозвать отклик")
      )));
  }
  app.replaceChildren(...children.filter(Boolean));
}

async function withdrawBid(id) {
  if (!confirm("Отозвать отклик?")) return;
  const { error } = await db.from("bids").delete().eq("id", id);
  if (error) return toast(friendlyError(error));
  toast("Отклик отозван");
  renderMyBids();
}

// ---------- Запуск ----------

async function init() {
  if (!configured) return render();
  await loadMe();
  db.auth.onAuthStateChange(async (event) => {
    if (event === "SIGNED_OUT") {
      me = null;
    }
  });
  render();
}

init();
