# Any number of spaces, in every theme (`feat/arcadia-details`, 2026-12-29)

Nothing limits how many spaces a person makes. With seven or more, some themes' row of them fell apart.

- **Each space has a place of its own to be pressed**, whatever their number: Teenage Engineering's dial takes the number from the library (its
  rules knew up to 15; from the sixteenth all stood on one point), shadcn's tabs keep a width (from the sixth they had none).
- **Where the row scrolls, the space in front is brought into view** (IBM Carbon's and Vercel's tabs, Ubuntu's dock, MS-DOS's drives):
  one shared rule in `behaviors/fit.ts`, each time another is in front; scrolled by hand, it stays where it was left.
- `tests/theme/many-spaces.test.ts` holds every theme to both, with 7 and with 18.
