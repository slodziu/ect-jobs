# ECT job search
A website that searches live teaching jobs in England, for trainee and early career teachers. There are no accounts: saved jobs stay in each visitor's own browser.

## How it runs
- `site/` is the whole website, hosted on GitHub Pages.
- Every morning `.github/workflows/site.yml` collects the latest jobs, saves them here and publishes the site. To run it by hand, open **Actions**, choose **Update site**, then **Run workflow**.
- If a run fails, the site keeps its last good list. The page warns visitors once the list is more than 3 days old.

## Files
- `collect.mjs` refreshes `site/jobs.json`. It reads every live advert from Teaching Vacancies, each new advert's own page, and Ofsted's latest monthly file. Needs Node 20+ and nothing installed.
- `advert-cache.json` and `postcode-cache.json` save it from looking the same things up twice.
- `outcodes.mjs` rebuilds the postcode areas. Only needed if postcodes change.
- `node --test` checks the advert-reading rules.

To try the site on your own computer, run `npx serve site`.

## Data and credits
- Jobs from [Teaching Vacancies](https://teaching-vacancies.service.gov.uk/) and school details from Ofsted, under the [Open Government Licence](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Nobody may be charged for contacting, interviewing or hiring people through Teaching Vacancies data.
- Tes and Eteach are only linked to, as their terms don't allow their adverts to be copied.
- Map data © OpenStreetMap contributors, Overture Maps Foundation, Natural Earth and GeoNames. Map drawn with [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) (BSD licence).

This is an independent tool, not a government service.
