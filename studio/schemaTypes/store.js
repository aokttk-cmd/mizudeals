import { defineField, defineType } from 'sanity';
import { categories, brandColors, hexColor } from './categories.js';

export const store = defineType({
  name: 'store',
  title: 'Store',
  type: 'document',
  groups: [
    { name: 'money', title: 'Affiliate' },
    { name: 'page', title: 'Store page' },
    { name: 'seo', title: 'SEO' },
  ],
  fields: [
    defineField({ name: 'name', title: 'Store name', type: 'string', validation: (r) => r.required() }),
    defineField({
      name: 'slug', title: 'Slug', type: 'slug',
      description: 'Used in links. Click “Generate”.',
      options: { source: 'name', maxLength: 64 },
      validation: (r) => r.required(),
    }),
    defineField({
      name: 'category', title: 'Category', type: 'string',
      options: { list: categories }, validation: (r) => r.required(),
    }),
    defineField({
      name: 'color', title: 'Card colour', type: 'string',
      description: 'Pick a brand colour or type a hex value like #ff7a00.',
      options: { list: brandColors }, initialValue: '#2b8cff', validation: hexColor,
    }),
    defineField({
      name: 'logo', title: 'Logo', type: 'image',
      description: 'Optional. Square PNG/SVG works best. Initials are shown if empty.',
    }),
    defineField({
      name: 'website', title: 'Store website', type: 'url',
      description: 'The store’s normal homepage. Used when there is no affiliate link.',
    }),
    defineField({
      name: 'affiliateUrl', title: 'Affiliate link', type: 'url', group: 'money',
      description: 'Your tracking link from the affiliate network (Awin, Impact, CJ, digidip…). Every “Shop” and “Get deal” click goes through it.',
    }),
    defineField({
      name: 'subIdParam', title: 'Sub-ID parameter', type: 'string', group: 'money',
      description: 'Optional. The network’s name for a click label, so its reports show which page and coupon earned: Awin “clickref”, Impact “subId1”, CJ “sid”, Rakuten “u1”. Leave empty if unsure.',
      validation: (r) => r.regex(/^[A-Za-z0-9_]+$/, { name: 'parameter name' }).error('Letters, numbers and _ only'),
    }),
    defineField({
      name: 'intro', title: 'Short intro', type: 'text', rows: 2, group: 'page',
      description: 'One or two sentences under the store name, e.g. what the store sells and who it’s for.',
      validation: (r) => r.max(300),
    }),
    defineField({
      name: 'about', title: 'About the store', type: 'text', rows: 8, group: 'page',
      description: 'Your own words about the store: what it sells, price range, when its big sales happen. Leave a blank line between paragraphs. Original text helps Google rank the page.',
    }),
    defineField({
      name: 'howToUse', title: 'How to use a code here', type: 'text', rows: 5, group: 'page',
      description: 'One step per line. Leave empty to show general steps.',
    }),
    defineField({
      name: 'shipping', title: 'Shipping & returns', type: 'text', rows: 4, group: 'page',
      description: 'Free-shipping threshold, delivery times, return window. Leave a blank line between paragraphs.',
    }),
    defineField({
      name: 'faqs', title: 'Store FAQs', type: 'array', group: 'page',
      description: 'Questions shoppers ask about this store. Common ones (how many codes, best discount) are added automatically.',
      of: [{
        type: 'object', name: 'qa',
        fields: [
          defineField({ name: 'question', title: 'Question', type: 'string', validation: (r) => r.required() }),
          defineField({ name: 'answer', title: 'Answer', type: 'text', rows: 3, validation: (r) => r.required() }),
        ],
        preview: { select: { title: 'question', subtitle: 'answer' } },
      }],
    }),
    defineField({
      name: 'relatedStores', title: 'Similar stores', type: 'array', group: 'page',
      description: 'Shown as “Stores like this”. Leave empty to pick stores from the same category.',
      of: [{ type: 'reference', to: [{ type: 'store' }] }],
      validation: (r) => r.max(8).unique(),
    }),
    defineField({
      name: 'author', title: 'Checked by', type: 'reference', to: [{ type: 'author' }], group: 'page',
      description: 'The team member who checks this store’s codes. Shown on the page as a trust signal.',
    }),
    defineField({
      name: 'seoTitle', title: 'Page title (Google)', type: 'string', group: 'seo',
      description: 'Optional. Default: “{Store} Promo Codes: {best offer} – {Month Year}”, updated automatically.',
      validation: (r) => r.max(70),
    }),
    defineField({
      name: 'metaDescription', title: 'Description (Google)', type: 'text', rows: 2, group: 'seo',
      description: 'Optional. Shown under the title in Google results. Default is written from the live offers.',
      validation: (r) => r.max(160),
    }),
    defineField({
      name: 'featured', title: 'Show in “Popular stores”', type: 'boolean', initialValue: true,
    }),
    defineField({
      name: 'order', title: 'Sort order', type: 'number',
      description: 'Lower numbers appear first.', initialValue: 100,
    }),
  ],
  orderings: [{ title: 'Sort order', name: 'orderAsc', by: [{ field: 'order', direction: 'asc' }] }],
  preview: {
    select: { title: 'name', subtitle: 'category', media: 'logo' },
  },
});
