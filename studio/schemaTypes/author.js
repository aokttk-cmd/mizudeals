import { defineField, defineType } from 'sanity';

// Team members shown on store pages ("Checked by") and on the About page. Use real people:
// a real name and role is one of the trust signals Google looks for on coupon sites.
export const author = defineType({
  name: 'author',
  title: 'Team member',
  type: 'document',
  fields: [
    defineField({ name: 'name', title: 'Name', type: 'string', validation: (r) => r.required() }),
    defineField({ name: 'role', title: 'Role', type: 'string', description: 'e.g. “Deals editor”' }),
    defineField({
      name: 'bio', title: 'Short bio', type: 'text', rows: 3,
      description: 'One or two sentences: what they check and what they know about.',
      validation: (r) => r.max(400),
    }),
    defineField({ name: 'photo', title: 'Photo', type: 'image', options: { hotspot: true } }),
  ],
  preview: { select: { title: 'name', subtitle: 'role', media: 'photo' } },
});
