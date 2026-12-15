import type { MetadataRoute } from 'next';

/**
 * Anti-Scraping Robots Policy:
 * Prevents search engine crawlers and automated bots from indexing or archiving
 * community governance records and association registry pages.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        disallow: ['/'],
      },
    ],
  };
}
