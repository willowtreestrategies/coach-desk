# Move Coach Desk to a custom subdomain

Use a subdomain of your own domain. The steps below use `coach.example.com` as a placeholder.

1. Verify ownership of the domain under the repository owner’s **Settings → Pages** and add the TXT record GitHub provides. [Verify a GitHub Pages domain](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages)
2. In the Coach Desk repository, open **Settings → Pages**. Keep **GitHub Actions** as the publishing source. Under **Custom domain**, enter your chosen hostname and click **Save** before creating the DNS record. The Actions publishing source stores the domain in Pages settings. [Configure a Pages subdomain](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site#configuring-a-subdomain)
3. At your DNS provider, add a **CNAME** for `coach` in the `example.com` zone, pointing to `willowtreestrategies.github.io`. Use just the target hostname in the record. Check the record with `dig +short CNAME coach.example.com`.
4. When GitHub finishes its DNS check and provisions the certificate, select **Enforce HTTPS** in the repository’s Pages settings. DNS and certificate provisioning can take up to 24 hours. [Secure a GitHub Pages site with HTTPS](https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https)

## Check after the move

- Open the custom hostname at `/` over HTTPS. Check that the old Pages address and the HTTP address redirect, demo mode loads, and the manifest and icons load. Open Coach Desk from a fresh home-screen shortcut on the new hostname.
- The browser stores the API key, settings, and reviewed runs per origin. Enter the key again, restore any custom settings, and reinstall the home-screen shortcut from the new URL.
- Repeat the CORS preflight with the new HTTPS origin. In Coach Desk, run **Check connection** and **Send a test workout to me**. Check a real runner’s calendar and activity access, comment posting, and watch delivery. [API verification and troubleshooting](API_NOTES.md)
