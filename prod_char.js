import puppeteer from "puppeteer";
import * as cheerio from "cheerio"; 
import fs from "fs";
import path from "path";

const productsFile = path.join(process.cwd(), "products.json");
const cookiesFile = path.join(process.cwd(), "cookies.json");
const resultFile = path.join(process.cwd(), "products_final.json");

class ATBProductParser {
  constructor() {
    this.browser = null;
    this.page = null;
    this.results = [];
  }

  async setupBrowser() {
    this.browser = await puppeteer.launch({
      headless: true,
      defaultViewport: null,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-blink-features=AutomationControlled",
      ],
    });

    this.page = await this.browser.newPage();

    // Обход detection
    await this.page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => false });
    });

    await this.page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    );

    // Загружаем куки
    if (fs.existsSync(cookiesFile)) {
      try {
        const cookies = JSON.parse(fs.readFileSync(cookiesFile, "utf-8"));
        await this.page.setCookie(...cookies);
        console.log(`✅ Загружено ${cookies.length} cookies`);
      } catch {
        console.log("⚠️ Файл cookies не найден или повреждён");
      }
    }
  }

  cleanNumber(str) {
    if (!str) return null;
    str = str.replace(/\s+/g, "").replace(",", ".");
    const num = parseFloat(str);
    return isNaN(num) ? null : num;
  }

  parseProductHTML(html, url) {
    const $ = cheerio.load(html);

    const name = $("h1.page-title.product-page__title").text().trim() || null;
    const imageUrl = $(".cardproduct-tabs__item.current img").attr("src") || null;
    const discountPrice = this.cleanNumber($(".product-price__top span").first().text());
    const price = this.cleanNumber($(".product-price__bottom span").first().text());
    const currencyCode = $(".product-price__currency-abbr").attr("title")?.trim() || "UAH";

    let breadcrumbs = $(".breadcrumb a")
      .map((i, el) => $(el).text().trim())
      .get()
      .filter((t) => t);

    if (!breadcrumbs.length) {
      const category = $(".b-addToCart").attr("data-category");
      if (category) breadcrumbs = [category, name].filter(Boolean);
      else breadcrumbs = [name].filter(Boolean);
    }

    return { name, imageUrl, breadcrumbs, price, discountPrice, currencyCode, sourceUrl: url };
  }

  async parseProduct(url) {
    try {
      await this.page.goto(url, { waitUntil: "domcontentloaded" });
      const html = await this.page.content();
      return this.parseProductHTML(html, url);
    } catch (err) {
      console.error("❌ Ошибка при парсинге:", url, err.message);
      return null;
    }
  }

  async run() {
    try {
      await this.setupBrowser();

      const data = JSON.parse(fs.readFileSync(productsFile, "utf-8"));
      const urls = data.map((p) => p.url);

      console.log(`🚀 Начинаем обработку ${urls.length} товаров...`);

      for (let i = 0; i < urls.length; i++) {
        console.log(`[${i + 1}/${urls.length}] ${urls[i]}`);
        const product = await this.parseProduct(urls[i]);
        if (product) this.results.push(product);

        // Автосейв каждые 50 товаров
        if ((i + 1) % 50 === 0) {
          fs.writeFileSync(resultFile + ".tmp", JSON.stringify(this.results, null, 2));
          console.log(`💾 Автосохранение (${this.results.length} товаров)`);
        }
      }

      // Финальное сохранение
      fs.writeFileSync(resultFile + ".tmp", JSON.stringify(this.results, null, 2));
      fs.renameSync(resultFile + ".tmp", resultFile);
      console.log(`\n✅ Парсинг завершен. Сохранено: ${this.results.length} товаров`);
    } finally {
      if (this.browser) await this.browser.close();
    }
  }
}

const parser = new ATBProductParser();
parser.run();
