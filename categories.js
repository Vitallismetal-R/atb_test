import puppeteer from "puppeteer";
import * as cheerio from "cheerio";
import fs from "fs";

const url = "https://www.atbmarket.com";
const aprove = "https://www.atbmarket.com/shop/catalog/wage?userApprove=true"; // +18
const outFile = "categories.json";
const outHTML = "categories.html";

const customagent =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const sizepage = { width: 1920, height: 1080 };

(async () => {
  const browser = await puppeteer.launch({
    headless: "new",
    ignoreHTTPSErrors: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--ignore-certificate-errors"],
  });

  const page = await browser.newPage();
  await page.setViewport(sizepage);
  await page.setUserAgent(customagent);

  // подтверждаем +18
  await page.goto(aprove, { waitUntil: "networkidle2" });

  // заходим на главную
  await page.goto(url, { waitUntil: "networkidle2" });

  // кликаем по кнопке открытия меню
  await page.waitForSelector(".top-header__toggle-menu", { visible: true });
  await page.click(".top-header__toggle-menu");

  // ждём, пока появится меню категорий
  await page.waitForSelector("#catalog-category .category-menu", { visible: true });

  // пауза, чтобы подкатегории успели подгрузиться
  await new Promise((r) => setTimeout(r, 1500));

  // делаем скрин для проверки
  await page.screenshot({ path: "категории.png" });

  // получаем HTML меню
  const menuHTML = await page.$eval("#catalog-category", (el) => el.innerHTML);

  // сохраняем HTML
  fs.writeFileSync(outHTML, menuHTML, "utf-8");

  await browser.close();

  const $ = cheerio.load(menuHTML);

  // парсер категорий и подкатегорий (плоский список)
  const categories = [];

  $("li.category-menu__item, li.submenu__item").each((_i, el) => {
    const link = $(el).find("a").first();
    if (!link || !link.length) return;

    const title =
      link.find("span.category-menu__link, span").first().text().trim() ||
      link.text().trim();

    const href = link.attr("href") ? url + link.attr("href") : null;

    if (title && href) {
      categories.push({ title, href });
    }
  });

  fs.writeFileSync(outFile, JSON.stringify(categories, null, 2), "utf-8");

  console.log("Категории сохранены в", outFile);
  console.log("HTML меню сохранён в", outHTML);
  console.log("Всего категорий найдено:", categories.length);
})();
