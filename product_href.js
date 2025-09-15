import puppeteer from "puppeteer";
import fs from "fs";
import path from "path";

// Пути к файлам
const categoriesFile = path.join(process.cwd(), "categories.json");
const outFile = path.join(process.cwd(), "products.json");
const cookiesFile = path.join(process.cwd(), "cookies.json");

class ATBParser {
  constructor() {
    this.browser = null;
    this.page = null;
    this.baseUrl = "https://www.atbmarket.com";
    this.products = [];
  }

  async setupBrowser(headless = true) {
    if (this.browser) {
      await this.browser.close();
    }
    this.browser = await puppeteer.launch({
      headless,
      defaultViewport: null,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-blink-features=AutomationControlled",
      ],
    });
    this.page = await this.browser.newPage();

    // Убираем navigator.webdriver
    await this.page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, "webdriver", {
        get: () => undefined,
      });
    });

    // Загружаем куки
    if (fs.existsSync(cookiesFile)) {
      const cookies = JSON.parse(fs.readFileSync(cookiesFile, "utf-8"));
      await this.page.setCookie(...cookies);
    }
  }

  async checkCloudflare() {
    const content = await this.page.content();
    return (
      content.includes("Checking your browser") ||
      content.includes("Cloudflare") ||
      content.includes("Please wait")
    );
  }

  async handleCloudflare(currentUrl) {
    console.log("⚠️ Обнаружена защита Cloudflare! Запускаем браузер с интерфейсом...");
    await this.setupBrowser(false);
    await this.page.goto(currentUrl, { waitUntil: "domcontentloaded" });

    console.log("Пройдите проверку Cloudflare и нажмите Enter в консоли...");
    await new Promise((resolve) => {
      process.stdin.once("data", () => resolve());
    });
    console.log("✅ Cloudflare пройдено вручную");
  }

  async parseCategories() {
    try {
      const data = fs.readFileSync(categoriesFile, "utf-8");
      return JSON.parse(data);
    } catch (err) {
      console.error("Ошибка при чтении категорий:", err);
      return [];
    }
  }

  async parseProductsFromCategory(category) {
    let pageNum = 1;
    let lastLink = null;
    let products = [];

    while (true) {
      const url = `${category.href}?page=${pageNum}`;
      console.log(`📂 Обработка категории "${category.title}" — страница ${pageNum}`);
      await this.page.goto(url, { waitUntil: "domcontentloaded" });

      // Проверка Cloudflare
      if (await this.checkCloudflare()) {
        await this.handleCloudflare(url);
        await this.page.goto(url, { waitUntil: "domcontentloaded" });
      }

      const items = await this.page.$$("article.catalog-item");
      if (items.length === 0) {
        console.log("❌ Товары не найдены. Переход к следующей категории");
        break;
      }

      let currentLastLink = null;
      for (let el of items) {
        try {
          const titleEl = await el.$(".catalog-item__title a");
          const title = await this.page.evaluate((a) => a.textContent.trim(), titleEl);
          const urlItem = await this.page.evaluate((a) => a.href, titleEl);
          currentLastLink = urlItem;

          if (title && urlItem) {
            products.push({
              category: category.title,
              categoryUrl: category.href,
              title,
              url: urlItem,
            });
          }
        } catch {}
      }

      if (currentLastLink === lastLink) {
        console.log("🔚 Конец категории");
        break;
      }

      lastLink = currentLastLink;
      pageNum++;
    }

    console.log(`✅ Найдено ${products.length} товаров в категории ${category.title}`);
    return products;
  }

  saveResults() {
    fs.writeFileSync(outFile, JSON.stringify(this.products, null, 2), "utf-8");
    console.log(`💾 Результаты сохранены в ${outFile}`);
  }

  async run() {
    await this.setupBrowser(true);

    const categories = await this.parseCategories();
    if (categories.length === 0) {
      console.error("Нет категорий для обработки");
      return;
    }

    for (let i = 0; i < categories.length; i++) {
      console.log(`\n=== Категория ${i + 1}/${categories.length}: ${categories[i].title} ===`);
      const products = await this.parseProductsFromCategory(categories[i]);
      this.products.push(...products);
      this.saveResults();
    }

    console.log(`\n🎉 Парсинг завершен. Всего товаров: ${this.products.length}`);
    await this.browser.close();
  }
}

const parser = new ATBParser();
parser.run();
