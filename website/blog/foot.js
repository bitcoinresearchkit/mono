// @ts-check
// The foot's Copy button (blog.mjs's footer, on every page), here since the site's policy runs no handler in an
// attribute; where the clipboard refuses or is missing (a page not served over HTTPS), it says to select the address.
const copy = /** @type {HTMLButtonElement} */ (document.querySelector("footer .follow button"));
copy.addEventListener("click", () => Promise.try(() => navigator.clipboard.writeText(/** @type {Element} */ (copy.previousElementSibling).textContent)).then(() => (copy.textContent = "Copied"), () => (copy.textContent = "Select the address to copy it")));
