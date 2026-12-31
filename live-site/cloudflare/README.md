# MedGzuri • Cloudflare Workers • v043

2026-12-31. ეს ასლი განკუთვნილია კოდის ჩასაბარებლად და ადგილობრივი ტესტებისთვის. **ამ საქაღალდის `site.mjs` პირდაპირ არ გამოაქვეყნოთ.** მასში ერთი მნიშვნელობა ამოღებულია. გაგზავნამდე აღადგინეთ ადგილობრივად და გადაამოწმეთ საკონტროლო ჯამი. ქვემოთ მოცემული ბრძანებები არაფერს აქვეყნებს.

## რა შედის ასლში

| ფაილი | როლი | რა შემოწმდა |
|---|---|---|
| `site.mjs` | `medgzuri-site` | v043-ის სრული მოდული. მხოლოდ Supabase-ის საჯარო გასაღების ადგილას წერია `__HANDOFF_SUPABASE_PUBLISHABLE_KEY__` |
| `api.mjs` | `medgzuri-catalog-api` | ემთხვევა ჩაბარებისას გამოყენებული API-ის ასლს, კოდში გასაღების მნიშვნელობა არ არის |
| `restore.py` | ზუსტი საწყისი ასლის აღდგენა | ამოწმებს ორივე მოდულის SHA-256-ს. არსებულ ფაილს არ ცვლის |
| `check.mjs`, `network43.mjs`, `test-*`, `bench/` | დამოუკიდებელი ტესტები | შემოწმებულია დამალული მნიშვნელობით. ხელოვნურ მოთხოვნებში ავტორიზაციის ველი ცარიელია. ტესტისთვის გამოიყენება მხოლოდ ფორმატის პრეფიქსი |
| `project.js`, `unpack.js`, `serve.mjs`, `fixture.json` | ტესტების დამხმარე ფაილები | საცდელი ჩანაწერები ხელოვნურია. `serve.mjs` სერვერს არ ხსნის |

`site.mjs`-ის თავში `bundled` მოიცავს ათ რესურსს. ესენია `index.html`, `catalog.css`, `catalog.js`, `med.css`, `icon.svg`, `privacy.html`, `privacy-en.html`, `privacy.css`, `dashboard.html` და `dashboard.js`. მთავარი გვერდი იყენებს `/catalog-v043b.js` მისამართს, რომელიც ამავე მოდულის `/catalog.js` რესურსს კითხულობს. ადრინდელი ვერსიები, სამუშაო პატჩები, ცოცხალი ბაზის ჩანაწერები და ანგარიშების სესიები ამ პაკეტში არ შედის.

## Worker bindings

The site uses `CATALOG` to reach the catalog API. Its `KA` binding targets the translation Worker in `translator.mjs`, which exports `Georgian` and uses the `AI` binding. The file is the deployed translation module, without a separate source map. The binding configuration and account settings remain in Cloudflare. See [the handoff index](../README.md) before attempting restoration. Never publish these templates directly.

## ადგილობრივი შემოწმება

ბრძანებები გაუშვით ამ საქაღალდიდან. გამოცდილი გარემოა Node.js 24.24.0, Python 3.12.16, Playwright 1.62.0 და Chromium 131.0.6778.0. `CHROMIUM` ცვლადში მიუთითეთ უკვე დაყენებული ბრაუზერის ფაილის მისამართი.

```sh
sha256sum -c SHA256SUMS
node --check site.mjs
node --check api.mjs
node --check translator.mjs
node check.mjs
node network43.mjs
node test-project.mjs
python3 -B test-ui.py
python3 -B test-pages.py
python3 -B bench/delayed.py
python3 -B bench/run.py site.mjs --runs 1
```

macOS-ზე პირველი ბრძანების ნაცვლად გამოიყენება `shasum -a 256 -c SHA256SUMS`.

**შედეგები.** 78 საკონტროლო სცენარი, 20 ქსელური სცენარი, ხუთი ხელოვნური ბარათის კლასიფიკაციის 520 შედარება, ინტერფეისის ოთხი და გვერდებად დაყოფის რვა კომბინაცია, ფონური ჩატვირთვის სამი შემთხვევა წარმატებით დასრულდა. 1 075 ხელოვნურ ჩანაწერზე 390 და 1 280 პიქსელის სიგანის ეკრანებისთვის შემოწმდა ძიება, ბოლო ბარათის დეტალები, შედარება, ცვლილება და ჩანაწერის მოხსნა. ეს ტესტები მოქმედ სერვისებს არ უკავშირდება.

## გამოცემის აღდგენა

ისტორიული `SUPABASE_PUBLISHABLE_KEY` უსაფრთხო საშუალებით მიაწოდეთ მხოლოდ ლოკალური პროცესის გარემოს. მნიშვნელობა ბრძანებაში, Git-ში, ჟურნალში ან ჩატში არ ჩაწეროთ. პირველი ბრძანება შედარებას მხოლოდ მეხსიერებაში ასრულებს. ბოლო ორი ბრძანება ქმნის კერძო დროებით საქაღალდესა და ახალ ფაილს. გამოიყენეთ Git-ის ფარგლებს გარეთ არსებული ადგილობრივი დროებითი დირექტორია.

```sh
python3 -B restore.py
private_dir="$(mktemp -d)"
python3 -B restore.py --output "$private_dir/site.mjs"
```
