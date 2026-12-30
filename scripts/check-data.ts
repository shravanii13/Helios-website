/** npm run data:check: validate data/*.json without touching the database. */
import { loadCatalogue } from "../src/lib/catalogue/load";
import { CatalogueError } from "../src/lib/catalogue/schema";

loadCatalogue()
  .then((c) => {
    console.log(
      `✔ data/ is valid: ${c.variants.length} variants, ${c.addons.length} add-ons, ${c.products.length} products, ` +
        `${c.service.serviceTypes.length} service types, ${c.finance.length} finance options, ${c.faq.length} FAQs.`,
    );
  })
  .catch((e) => {
    console.error(e instanceof CatalogueError ? `✖ ${e.message}` : e);
    process.exit(1);
  });
