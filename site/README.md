# Landing page

The simie.io landing page: plain HTML, CSS and JS, no build step. It is published with the app by `.github/workflows/deploy.yml`:

- this folder goes to the root of the site;
- the React app (`npm run build:site`) goes to `/app/`, so the landing page's `app/index.html` links work.

**Custom domain:** when you own simie.io, add a file here called `CNAME` containing just `simie.io`, point the domain's DNS at GitHub Pages, and set the domain in the repo's Settings → Pages.

**Sign-up form:** still a dummy. It saves the name in the browser so the app can greet the student, sends nothing, and opens the app. `apps-script.gs` is kept for saving sign-ups to Google Sheets later.
