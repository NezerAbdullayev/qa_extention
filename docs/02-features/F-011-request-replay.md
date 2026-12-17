# F-011 — Postman (request-i redaktə edib yenidən göndərmək, 4-cü tab)

**Status:** 🔵 Hazırlanır (2.5.17) · **Mərhələ:** v0.3 · **Tələblər:** —

## Niyə
- **QA:** eyni API-ni fərqli data ilə tez-tez vurmaq (test datası yaratmaq, sərhəd hallarını yoxlamaq) — formu hər dəfə əl ilə doldurmadan.
- **Frontend:** backend-in müəyyən cavabına (xəta, boş siyahı, böyük data) necə reaksiya verdiyini tez yoxlamaq; Postman-a token / cookie köçürmədən.

## İstifadəçi hekayəsi
> **QA / developer** kimi, **qeyd olunmuş request-i işarələyib ayrıca siyahıya salmaq, sonra onun URL / header / body-sini dəyişib yenidən göndərmək** istəyirəm ki, **Postman açmadan, saytdakı login ilə eyni API-ni istədiyim data ilə vura bilim**.

## UI / Axın
0. **Göndərmə həmişə aktivdir (2.12.0-dan):** Enable ⇄ Disable düyməsi ləğv olundu — **Send** və qrupun **▶**-si dərhal işləyir. Sorğu yalnız istifadəçi Send / ▶ basanda gedir. Toolbar-ın altında açılıb-bağlanan **"İstifadə qaydası"** (State tab-ındakı kimi).
1. **Network** və **Saxlanmışlar** tab-larında hər sətirdə yeni düymə — **kağız təyyarə ikonu** (✈ "send"), 💾-nin yanında, eyni ölçü / stil; tooltip: **"Postman-a göndər"** (R7) → request **4-cü tab**-a düşür (sayğac artır, qısa toast).
2. **4-cü tab — "Postman (N)"** (R1b) — göndərilmiş request-lərin siyahısı (F-008 kimi sətirlər: ad · method · son status).
3. Sətrə klik → redaktə forması açılır:
   - **Method** (dropdown) + **URL** (query parametrləri URL-in içində)
   - **Headers** — açar = dəyər cədvəli (əlavə et / sil). Brauzerin icazə vermədiyi header-lər (`Cookie`, `Host`, `Origin`, `Content-Length`…) göstərilmir.
   - **Body** — mətn sahəsi; JSON-dursa format yoxlanılır (səhv JSON → xəbərdarlıq, göndərmə bloklanmır)
4. **Send** → cavab altda: **status · müddət (ms) · response** (JsonTree, resize olunan qutu — 2.5.15). Təsdiq soruşulmur (R4).
5. **↺ Qaytar** — redaktələri silib son **💾 saxlanılmış** vəziyyətə, 💾 heç basılmayıbsa qeyd olunmuş request-ə qayıdır (R3, R18).
   **💾** (↺-in solunda, 2.14.0) — formanın hazırkı method / URL / header / body-sini saxlayır. Case və skriptlərə aid deyil. Saxlanandan sonra ilk qeyd olunmuş vəziyyətə qayıtmaq olmur; qrupdakı API üçün saxlanılan daimidir.

```
Network · Saxlanmışlar · State · Postman (2)
┌──────────────────────────────────────────┐
│ [＋ Yeni modul] [＋ Yeni qrup] [⬆ Import] │
│ ▸ İstifadə qaydası                       │
├──────────────────────────────────────────┤
│ ▾ register        POST   201             │
│   POST ▾ │ http://localhost:3000/api/... │
│   Headers  Authorization │ Bearer eyJ…  ✕│
│            Content-Type  │ application/… ✕│
│            + header                      │
│   Body  { "name": "Test", "regionId": 5 }│
│   [ Send ]  💾  ↺                         │
│   201 · 184 ms                           │
│   ▾ { id: 77, name: "Test", … }          │
│ ▸ objects         GET    200             │
└──────────────────────────────────────────┘
```

## Texniki qeydlər
### Göndərmə — saytın öz səhifəsinin içindən (qərar R1)
Background aktiv tab-a `chrome.debugger` ilə qoşulur (artıq Record / Watch üçün istifadə olunur) və `Runtime.evaluate` ilə səhifənin içində `fetch` işlədir — DevTools Console-a `fetch(...)` yazmaq kimi:

```js
chrome.debugger.sendCommand({ tabId }, 'Runtime.evaluate', {
  expression: `(async () => {
    const t0 = performance.now();
    const res = await fetch(URL, { method, headers, body, credentials: 'include' });
    return { status: res.status, statusText: res.statusText,
             headers: Object.fromEntries(res.headers), body: await res.text(),
             ms: Math.round(performance.now() - t0) };
  })()`,
  awaitPromise: true,
  returnByValue: true,
});
```

Niyə belə:
- Cookie / sessiya avtomatik gedir (saytdakı login ilə).
- CORS yoxdur — sorğu saytın öz origin-indən gedir.
- Yeni icazə lazım deyil (`host_permissions` yox).
- Qeyd gedirsə, göndərilən sorğu "Network" siyahısına da düşür.

Alternativ (rədd edildi): extension-un öz `fetch`-i — cookie getmir, `<all_urls>` icazəsi lazımdır, Network-də görünmür.

### Məlumat — IndexedDB-də (R5)
- Bütün sorğular (**qrupsuzlar da**, 2.15.1) redaktə, 💾 vəziyyəti və son cavabla birlikdə **IndexedDB-də** saxlanılır: panel / brauzer bağlananda **itmir**. Yalnız 🗑 (və ya qrupun ✕-i) silir.
- Hər element: orijinal request-in kopyası (`method`, `url`, `requestHeaders`, `postData`) + redaktə olunmuş versiya (R3) + son cavab.

### Məhdudiyyətlər
- **Sorğu aktiv tab-ın içindən gedir** — həmin tab-da bu API-ni çağıran **tətbiq** açıq olmalıdır. Origin yoxlaması **yoxdur** (R9): frontend adətən başqa domendəki API-ni çağırır (`localhost:3000` → `api.test.az`); sorğu tətbiqin özü kimi CORS-dan keçir. Alınmasa (CORS / şəbəkə) xəta və bu izah göstərilir.
- Göndərmə zamanı debugger qoşulur → Chrome-un "API Lens started debugging" zolağı (Record-dakı kimi). Record / Watch gedirsə sessiya paylaşılır.
- Binary cavablar (şəkil, fayl) ilk versiyada düzgün göstərilmir — yalnız JSON / mətn.
- `Authorization` token-i qeyd anındakı dəyərdir; vaxtı bitibsə formda dəyişilir və ya **🔑 Token** ilə yenilənir (aşağıda).

## 🔑 Token düyməsi (R10, 2.5.18)
Panelin **başlığında, "API Lens" yazısı ilə sağdakı ikonların tam ortasında** **🔑 Mövcud Tokeni əldə et** düyməsi (2.5.21; əvvəl Postman toolbar-ında idi). Basanda aktiv tab-dan **mövcud token** tapılır, saxlanılır və bütün Postman sorğularına tətbiq olunur.

Token haqqında ayrıca yazı göstərilmir (2.12.1). Saxlanılan tokenin müddəti (`exp`) bitəndə düymə özü **qırmızı** olur və yazısı **"Tokenin müddəti bitib, əldə et"**-ə dəyişir; yeni token götürüləndə əvvəlki görünüşə qayıdır. `exp`-i olmayan tokenin müddəti bilinmir — düymə adi qalır.

### Harada axtarılır (hamısı yoxlanılır)
| # | Mənbə | Nə götürülür |
|---|---|---|
| 1 | **Qeyd olunmuş request-lər** (Record-un tab-ı = aktiv tab) | Ən son request-in `Authorization` (və ya `X-Access-Token`, `X-Auth-Token`, `Token`) header-i — **olduğu kimi** (`Bearer …`, `Basic …`) və həmin header adı ilə |
| 2 | `localStorage`, `sessionStorage` | Dəyər JWT-dirsə; və ya JSON-un içində (iç-içə, `redux-persist` kimi string-ləşdirilmiş JSON da) adı `token / jwt / auth / access` olan sahə |
| 3 | `IndexedDB` (məs. Firebase) | Eyni qayda, hər store-dan ilk 50 qeyd |
| 4 | Cookie-lər (`HttpOnly` daxil, CDP `Network.getCookies`) | JWT dəyər və ya adı `token / jwt / auth / access` olan cookie |

### Seçim qaydası
- Adında `refresh` olan tokenlər **götürülmür** (API-yə göndərilməməlidir).
- JWT-dirsə `exp` yoxlanılır: **vaxtı bitmiş tokenlər atılır**.
- Prioritet: qeyd olunmuş header (tətbiqin həqiqətən göndərdiyi) → storage-da `access` adlı → JWT → digər. Bərabərdirsə `exp`-i ən gec olan.
- Storage / cookie-dən gələn token `Authorization: Bearer <token>` kimi göndərilir (dəyər artıq `Bearer` ilə başlayırsa — olduğu kimi).

### Tətbiq
- Token tapılanda Postman siyahısındakı **bütün** request-lərdə həmin header dəyişdirilir (yoxdursa əlavə olunur).
- Sonradan ✈ ilə əlavə olunan request-lərə və "Orijinala qaytar"-a da avtomatik tətbiq olunur.
- Formda əl ilə dəyişmək yenə mümkündür (Send formdakı dəyəri göndərir).

### Bildiriş
- Uğurlu → yaşıl toast: haradan götürüldü və neçə sorğuya tətbiq olundu.
- Uğursuz → qırmızı toast: səbəb (token tapılmadı / hamısının vaxtı bitib / səhifəyə qoşulmaq olmadı / aktiv tab yoxdur).

### Saxlanma
- Token **Saxlanmışlar ilə eyni IndexedDB-də** (`api-lens` → `settings` store) saxlanılır: panel bağlananda və brauzer bağlananda **itmir**.

## 📁 Qruplar (R11, 2.5.22)
Toolbar-da **＋ Yeni qrup** düyməsi.

1. Basanda pəncərə açılır: **qrupun adı** + Postman siyahısında **qrupu olmayan** API-lərin checkbox siyahısı.
2. **Tətbiq et** → qrup yaranır, seçilmiş API-lər onun altına keçir. **Heç nə seçilməsə də** qrup yaranır (boş qrup).
3. Siyahıda əvvəlcə qruplar (açılıb-bağlanan başlıq: 📁 ad · say), altında **Qrupsuz** API-lər.
4. Qrup başlığında:
   - **＋** — həmin pəncərə: adı dəyişmək və qrupsuz API-lərdən yenisini əlavə etmək,
   - **✕** — qrupu silmək: əvvəlcə başlıqda **təsdiq** soruşulur ("«Ad» qrupu və içindəki N API silinsin? Bəli / Xeyr"); Bəli → qrup **içindəki API-lərlə birlikdə** silinir (2.5.27).
5. Ad boş ola bilməz; eyni adda ikinci qrup yaradılmır (böyük / kiçik hərf fərq etmir) → pəncərədə xəbərdarlıq.
6. Bir API yalnız bir qrupda olur. Qrupdakı API silinəndə (🗑) qrupdan da çıxır.
7. **Sürükləmə (2.5.24):**
   - **Qrupu** başlığından (⠿) tutub başqa qrupun üstünə / altına atmaq → qrupların **sırası** dəyişir (yeni sıra IndexedDB-də saxlanılır).
   - **API-ni** (⠿) tutub qrupun başlığına və ya içinə atmaq → həmin qrupa keçir. Qrupsuz API-lər də, başqa qrupdakılar da köçürülə bilər.
   - API-ni **Qrupsuz** başlığına atmaq → qrupdan çıxır.
   - Atılacaq yer sürükləmə zamanı işıqlanır (qrup üçün mavi xətt — üstü / altı; API üçün qrup çərçivəsi).

**Saxlanma (2.5.23–2.5.25):** qruplar (ad + sıra) **və içindəki API-lər** (orijinal, redaktə, son cavab) **IndexedDB-də daimi** saxlanılır (`settings` → `postmanGroups`, `postmanGroupItems`): panel / brauzer bağlananda itmir. **Qrupsuz** API-lər də 2.15.1-dən eyni yerdə saxlanılır. Qrup ✕ ilə (təsdiqlə) silinəndə içindəki API-lər də bazadan silinir.

**Başlıq düymələri (2.6.4):** qrup / modul başlığında say göstərilmir; yalnız ▶ (qrupda) görünür, qalan düymələr (⬇ 🔑 ＋📁 ＋ ✕) **…** arxasındadır — üzərinə gələndə (və ya klaviatura fokusunda) 0.3 san animasiya ilə açılır, siçan çəkiləndə yığılır.

**Açıq / bağlı (2.6.3):** Postman tab-ına girəndə bütün modullar və qruplar **bağlı** görünür; başlığa klik açır / bağlayır. ▶ basılan qrup nəticəni göstərmək üçün özü açılır; modula qrup atılanda modul açılır.

**Hündürlük (2.5.35):** açıq qrupun gövdəsi (API-lər + ▶ nəticəsi) məzmuna görə uzanır; alt kənarını dartıb **böyütmək / kiçiltmək** olar (sonra içində scroll), iki klik → avtomatik ölçüyə qayıdır. Ölçü hər qrup üçün ayrıca yadda qalır.

### 🔑 Qrupun öz tokeni (R12, 2.5.30)
- Qrup başlığında **🔑** düyməsi → pəncərə: **header adı** (default `Authorization`) + **token dəyəri** (məs. `Bearer eyJ…`) və iki düymə:
  - **Yadda saxla** — qrupa token verilir; qrupdakı bütün API-lərə dərhal tətbiq olunur,
  - **Tokeni sil** — qrupun tokeni silinir; API-lər yenidən **ümumi 🔑 tokeni** işlədir.
- Qayda (R12): qrupun tokeni **varsa** — içindəki sorğular **onu** işlədir; **yoxdursa** — ümumi 🔑 token (Mövcud Tokeni əldə et).
- **Qrupun tokeni üstündür:** ümumi 🔑 basılanda tokeni olan qrupların API-lərinə toxunulmur.
- API qrupa keçəndə (pəncərə və ya sürükləmə) həmin qrupun tokenini alır; Qrupsuz-a keçəndə — ümumi tokeni. "Orijinala qaytar" da eyni qaydanı işlədir.
- Tokeni olan qrupun başlığında 🔑 rəngli görünür (tooltip: header və qısaldılmış dəyər).
- Qrupun tokeni qrupla birlikdə IndexedDB-də daimi saxlanılır.

### 🧩 Skriptlər və ardıcıl işlətmə (R13, 2.5.31)
Qrup **ssenari** kimi işləyir: API-lər sırayla göndərilir, birinin cavabındakı dəyəri növbəti götürür.

**Hər API-nin formasında "🧩 Skript" düyməsi** (istəyə bağlı, JavaScript) — **popup** açır (2.5.37), iki tab: **Sorğudan əvvəl** | **Cavabdan sonra** (skripti olan tab-da yaşıl nöqtə). Böyük redaktor (Tab → 2 boşluq), açılan "Skriptdə nələrdən istifadə etmək olar" siyahısı; **Yadda saxla** (Ctrl+S) saxlayır, Ləğv et / Esc / kənara klik dəyişikliyi atır. Formada düymənin yanında hansı skriptin olduğu görünür (✓ / –).
- **Sorğudan əvvəl** — göndərmədən əvvəl işləyir; `req`-i (method, url, headers obyekti, body) dəyişə bilər.
- **Cavabdan sonra** — cavab gələndən sonra işləyir; dəyər götürüb `vars`-a yazır.
- Skriptdə olanlar: `vars` (dəyişənlər), `req`, `res` (`status`, `statusText`, `headers`, `body`, `json`, `ms`), `log(...)`, `stop(mesaj)`; `await` işlədilə bilər; səhifənin öz obyektləri (`location`, `localStorage` …) əlçatandır.
- URL-də, header-də və body-də **`{{ad}}`** → `vars.ad` ilə əvəz olunur (pre-skriptdən sonra). Tapılmayan `{{ad}}` olduğu kimi qalır.

**Qrup başlığında ▶ (Ardıcıl işlət):**
- Qrupdakı API-lər **yuxarıdan aşağı** sırayla göndərilir; sıra API-ləri qrup içində ⠿ ilə sürükləməklə dəyişir (sətirlər nömrələnir).
- Dayanır: şəbəkə xətası, skript xətası, `stop()`; **post-skripti olmayan** API-də 4xx/5xx (post-skript varsa, qərarı o verir). ■ ilə əl ilə dayandırılır.
- Təsdiq soruşulmur — lokal və deploy olunmuş saytda dərhal işləyir (prod təsdiqi 2.5.34-də istifadəçinin istəyi ilə götürüldü).
- Nəticə qrup başlığının altında: hər addımın statusu, müddəti, xətası; sonda `vars`. Hər API-nin son cavabı (log-larla) öz formasında görünür.
- **Dəyişənlər qrupa aiddir** və IndexedDB-də qrupla saxlanılır; tək Send də həmin dəyişənləri işlədir və yeniləyir. Qrupsuz API-nin Send-i boş `vars` ilə işləyir. "vars-ı sıfırla" ilə təmizlənir.
- Skriptlər saytın səhifəsinin içində, DevTools konsolu kimi işləyir (`Runtime.evaluate`) — saytın CSP-si mane olmur; localhost və deploy olunmuş saytda eyni işləyir.
- ⚠ Skript saytın səhifəsinə tam çıxışla işləyir — yalnız özünüzün yazdığı / yoxladığınız skriptləri işlədin.

### ⬇ ⬆ Qrupu paylaşmaq — Export / Import (R14, 2.5.32)
Qrup **həmkara fayl kimi** göndərilir: o, Import edəndə eyni qrupu, içindəki API-ləri (sıra ilə) və skriptləri görür.
- **⬇ Export** (qrup başlığında) → `<qrupun-adı>_<tarix>.apilens.json` yüklənir. Faylı Slack / e-poçt ilə göndərirsiniz.
- **⬆ Import** (toolbar, ＋ Yeni qrup-un yanında) → `.json` faylı seçilir → qrup yaranır; ad artıq varsa `Ad (2)`. Uğurlu → yaşıl toast ("«Ad» — N API"), səhv fayl → qırmızı.
- Faylda: qrupun adı, hər API-nin adı, orijinal və redaktə olunmuş request (method, URL, header-lər, body — `{{ad}}`-lar daxil), 🧩 skriptlər, sıra.
- **Faylda olmur (təhlükəsizlik, R14):** tokenlər — `Authorization`, adında `token` / `auth` / `api-key` / `session` / `csrf` / `xsrf` olan header-lər, ümumi və qrupun 🔑 token header-i; qrupun 🔑 tokeni; `vars`; son cavablar. Import edən **öz** 🔑 tokenini işlədir (import zamanı tətbiq olunur).
- **URL, body və case dəyərlərindəki parol / token `***` olur (2.12.2):** adı `password`, `pwd`, `secret`, `…token`, `apiKey`, `sessionId` və s. olan sahələr — JSON (iç-içə də), form, multipart, URL query; hər yerdə JWT (`eyJ…`). `{{ad}}` dəyərləri saxlanılır. Yalnız faylda — paneldəki sorğu dəyişmir; import edən `***` yerinə öz dəyərini yazır. Kod: `background/redact.ts`.
- ⚠ Skriptlərin içinə əl ilə yazılmış parol (JWT olmayan) və adından bilinməyən sahələrdəki gizli dəyərlər faylda qalır — göndərməzdən əvvəl yoxlayın.
- Import olunan fayl format (`api-lens-postman-group`) və versiya ilə yoxlanılır; başqa fayl qəbul edilmir. Import olunmuş qrup adi qrup kimi IndexedDB-də daimi saxlanılır.

### 📦 Modullar (R15, 2.6.0)
**Modul** — qruplardan bir pillə yuxarı konteyner: içində **📁 qruplar** və **API-lər** olur.
- Toolbar: **＋ Yeni modul** (＋ Yeni qrup-un yanında). Pəncərə qrupunku kimidir: ad + qrupsuz API-lərdən seçim (boş modul da olar).
- Modulun adı başlıqda **BÖYÜK HƏRFLƏRLƏ** göstərilir (2.6.6; saxlanılan ad dəyişmir).
- Modul başlığı: ⠿ ▾ 📦 ad, say, ⬇ Export, 🔑, **＋📁** (modulun içində yeni qrup), ＋ (ad dəyiş / API əlavə et), ✕ (təsdiqlə — **içindəki qruplar və bütün API-lərlə** birlikdə silinir).
- **Modulda ▶ yoxdur** — ardıcıl işlətmə yalnız qruplarda olur; modulun içindəki qrupların öz ▶-i, `vars`-ı, 🔑-u var. Modulun birbaşa içindəki API-lər tək-tək Send ilə göndərilir.
- Qrup yaradanda / redaktə edəndə **Modul** seçilir (və ya "— Modulsuz —"). Modul modulun içinə qoyulmur (bir pillə).
- Sürükləmə: qrupu modulun başlığının **ortasına** atmaq → modulun içinə; modulun içindəki qrupu üst səviyyədəki qrupun / modulun yuxarı / aşağı yarısına atmaq → çıxır. API-ni modula atmaq → modulun birbaşa API-si. Modulun öz sırası da sürükləmə ilə dəyişir.
- 🔑 Token qaydası: API-nin qrupunun tokeni → (qrup modulun içindədirsə) **modulun tokeni** → ümumi 🔑 token.
- ⬇ Export modulu bütöv fayl kimi verir (qruplar + API-lər + skriptlər, tokensiz); ⬆ Import modulu eyni quruluşla yaradır.
- Modullar və içindəkilər IndexedDB-də qruplar kimi daimi saxlanılır.

### 🗂 Case-lər — bir API-nin variantları (R16, 2.7.0)
Oxşar sorğuları (məs. ərizə növləri) hər dəfə ayrıca yaratmamaq üçün **bir API-də bir neçə case** saxlanılır; dropdown-dan seçilən case-in dəyərləri sorğuya qoyulur.
- **Case** = ad + **açar → dəyər** siyahısı. Məs. «Qeydiyyat»: `applicationType = REGISTRATION`, `formCode = 101`; «Məlumat dəyişikliyi»: `applicationType = CHANGE`, `formCode = 205`.
- API formasında **Case: [Qeydiyyat ▾]** dropdown + **⚙** düyməsi. ⚙ → popup: case-lər siyahısı, hər birinin adı və açar / dəyər sətirləri; **＋ Yeni case**, **⧉ Kopyala** (oxşar case-i kopyalayıb az dəyişmək üçün), **✕ Sil**; Yadda saxla / Ləğv et.
- Seçim **hər API-yə aiddir** (R16 qərarı): digər API-lərə təsir etmir. Dropdown-da "— Case yoxdur —" da var.
- Dəyərlər URL / header / body-də **`{{açar}}`** ilə işlənir — `vars`-dan **üstündür** (eyni ad olsa case-in dəyəri gedir). Skriptlərdə **`data`** obyekti kimi əlçatandır (`data.applicationType`). Case dəyərləri `vars`-a yazılmır, başqa API-lərə keçmir.
- Dəyərlər mətn kimi qoyulur: body-də `"{{açar}}"` (dırnaqla) mətn, `{{açar}}` (dırnaqsız) rəqəm / true kimi gedir.
- **Send** və **▶** həmin API-də **seçilmiş** case ilə göndərir (R16: yalnız seçilən case). API sətrində seçilmiş case-in adı nişan kimi görünür.
- **📋 Array-dan əlavə et (2.8.0):** case pəncərəsində JSON array yapışdırılır → hər element bir case olur. Obyekt array-i: **ad** = `name` sahəsi, **dəyər** = `id` sahəsi (hər ikisinin sahə adı dəyişdirilə bilər), dəyər **açar** adı ilə yazılır (default — hazırkı case-in ilk açarı, yoxdursa `value`). Sadə array (`["A","B"]`) → ad da, dəyər də elementin özü. Eyni adlı case artıq varsa — atlanır. Əlavə olunacaq sayı əvvəlcədən göstərilir; səhv JSON → xəbərdarlıq.
- Case-lər API ilə birlikdə saxlanılır (qrupdakı API-lər — IndexedDB) və **Export / Import**-a daxildir.

## Qəbul meyarları
- [ ] ✈ düymələri həmişə görünür; Send və ▶ əlavə aktivləşdirmə olmadan işləyir
- [ ] Network və Saxlanmışlar-da ✈ basanda request Postman tab-ına düşür (sayğac artır)
- [ ] Postman-da sətrə klik → method, URL, header-lər, body redaktə olunur
- [ ] Send → sorğu aktiv tab-dan (cookie ilə) gedir, status / müddət / response görünür
- [ ] Göndərilə bilməyəndə (CORS / şəbəkə / səhv URL) xəta mətni və izah görünür
- [ ] Səhv JSON body → xəbərdarlıq
- [ ] Redaktə yadda qalır; "Orijinala qaytar" ilkin request-ə qaytarır
- [x] Panel bağlanması → siyahı **qalır** (qrupsuzlar da); elementi tək-tək silmək olur
- [ ] 🔑 Token: qeyd olunmuş header / localStorage / sessionStorage / IndexedDB / cookie-dən token tapılır; refresh və vaxtı bitmiş tokenlər götürülmür
- [ ] Token bütün Postman request-lərinə, sonra əlavə olunanlara və "Orijinala qaytar"-a tətbiq olunur
- [ ] Uğurlu → yaşıl toast; uğursuz → qırmızı toast və səbəb
- [ ] Token panel / brauzer bağlanandan sonra da qalır; müddəti bitəndə 🔑 düyməsi qırmızı olur
- [ ] ＋ Yeni qrup: ad + qrupsuz API-lərdən seçim; seçim olmadan da qrup yaranır
- [ ] Qrup başlığında ＋ (ad dəyiş / API əlavə et) və ✕ (təsdiq → qrup içindəki API-lərlə birlikdə silinir; Xeyr → heç nə dəyişmir)
- [ ] Boş və ya təkrar ad → xəbərdarlıq
- [ ] Qrupu sürükləyib sırasını dəyişmək olur; sıra panel bağlanandan sonra da qalır
- [ ] API-ni sürükləyib qrupa atmaq (qrupsuzdan və ya başqa qrupdan) və Qrupsuz-a qaytarmaq olur
- [ ] Qrupun 🔑 tokeni: varsa içindəki sorğular onu, yoxdursa ümumi tokeni işlədir; ümumi 🔑 tokeni olan qrupa toxunmur; Tokeni sil → ümumi tokenə qayıdır
- [ ] 🧩 Skript: pre / post skript yazmaq olur, yadda qalır; `{{ad}}` vars-dan əvəz olunur; log və skript xətası cavabda görünür
- [ ] ▶ qrupu sırayla işlədir; 1-ci API-nin cavabından götürülən dəyər 2-ci API-də işlənir; xəta / stop() / ■ → dayanır; təsdiq soruşmur
- [ ] Qrup içində API-lərin sırası sürükləmə ilə dəyişir və qalır
- [ ] 📦 Modul: yaratmaq, içinə qrup və API əlavə etmək (pəncərə + sürükləmə); modulda ▶ yoxdur, içindəki qruplarda var; silmə içindəkilərlə birlikdə; export / import modulu bütöv daşıyır
- [ ] 🗂 Case: API-də case yaratmaq / kopyalamaq / silmək; dropdown seçimi {{açar}}-ları dəyişir; Send və ▶ seçilmiş case ilə gedir; export / import case-ləri daşıyır
- [ ] ⬇ Export → .apilens.json; ⬆ Import → eyni qrup, API-lər (sıra ilə) və skriptlər yaranır; ad təkrarlananda "(2)"; tokenlər və vars faylda yoxdur; səhv fayl → qırmızı toast

## Daxil deyil (ilk versiya)
- Kolleksiyalar / qovluqlar
- Qlobal environment-lər (dəyişənlər yalnız qrupa aiddir — R13)
- Toplu / paralel göndərmə (QA "data vurma" ssenariləri)
- Cavabların müqayisəsi (sonra F-004 ilə ola bilər)
- Binary / fayl yükləmə (multipart)

## Qərarlar
| # | Sual | Qərar |
|---|---|---|
| R1 | Kim göndərir | **Saytın öz səhifəsi** (`Runtime.evaluate` → `fetch`, cookie ilə) |
| R2 | Ayrı tab, yoxsa Saxlanmışlar | **Ayrı 4-cü tab** (2026-11-06) |
| R3 | Redaktə yadda qalsın | **Bəli** + "Orijinala qaytar" |
| R18 | ↺ hara qaytarsın | **Son 💾 saxlanılan vəziyyətə**, ilk sorğuya yox (2026-12-17, 2.14.0) |
| R1b | Tab-ın adı | **Postman (N)** — tanış ad, nə etdiyi dərhal aydındır |
| R4 | POST / PUT / DELETE təsdiqi | **Xeyr** — Send dərhal göndərir |
| R5 | Siyahı saxlanılsın | **Bəli, hamısı** — IndexedDB-də: qrupdakılar 2.5.25-dən, qrupsuzlar 2.15.1-dən (2026-12-17; əvvəl panel bağlananda itirdi) |
| R6 | Aktivləşdirmə | Tab-ın öz **Enable ⇄ Disable** düyməsi — **yalnız Send-i** aktivləşdirir; ✈ və siyahı həmişə işləyir, Disable siyahını silmir (2026-12-07, 2.5.17). **Ləğv olundu** — düymə yoxdur, göndərmə həmişə aktivdir (2026-12-17, 2.12.0) |
| R7 | Göndərmə düyməsi | **✈ kağız təyyarə** ikonu, 💾-nin yanında, tooltip "Postman-a göndər"; **Network və Saxlanmışlar**-da |
| R8 | Saxlanmışlardan da göndərmək | **Bəli** |
| R9 | Aktiv tab ilə API eyni origin olmalıdır? | **Xeyr** (koda keçəndə dəyişdi) — API çox vaxt başqa domendədir; sorğu tətbiq kimi gedir |
| R10 | Token avtomatik götürülsün | **Bəli** — 🔑 Token düyməsi; bütün mənbələr yoxlanılır, bütün sorğulara tətbiq olunur, IndexedDB-də daimi saxlanılır (2026-12-07, 2.5.18) |
| R11 | Postman-da qruplaşdırma | **Bəli** — ＋ Yeni qrup, ad + qrupsuz API-lərdən seçim (boş qrup da olar); qruplar IndexedDB-də daimi, API-lər yaddaşda ; sürükləmə ilə sıra və qrupa köçürmə (2026-12-07, 2.5.22–2.5.24) |
| R12 | Qrupun öz tokeni | **Bəli** — qrup başlığında 🔑 (Yadda saxla / Tokeni sil); varsa qrupun tokeni, yoxdursa ümumi 🔑 token; qrupun tokeni üstündür (2026-12-07, 2.5.30) |
| R13 | Ardıcıl ssenari | **Bəli — tam JS skript (B variantı)**: pre / post skript, `vars`, `{{ad}}`, qrupda ▶ ardıcıl işlətmə; dəyişənlər qrupa aid (2026-12-08, 2.5.31); prod təsdiqi yoxdur (2.5.34) |
| R14 | Qrupu başqa user-ə göndərmək | **Bəli — JSON fayl** (⬇ Export / ⬆ Import); tokenlər, vars və cavablar faylda olmur (2026-12-08, 2.5.32) |
| R15 | Modullar | **Bəli** — qruplardan yuxarı konteyner (qruplar + API-lər), modulda ▶ yoxdur, içindəki qruplarda var; bir pillə (modul modula girmir) (2026-12-08, 2.6.0) |
| R16 | Case-lər (variantlar) | **Bəli — hər API-də ayrıca**; açar → dəyər, dropdown seçimi, {{açar}} vars-dan üstün, skriptdə `data`; ▶ yalnız seçilən case ilə (2026-12-08, 2.7.0) |

## Kod
- `extension/src/background/postman.ts` — header süzgəci (`Cookie`, `Origin`, `Sec-*`, `:authority`…), səhifədə işləyən `fetch` (arqumentlər JSON kimi ötürülür, koda yapışdırılmır), debugger sessiyası paylaşılır / müvəqqəti qoşulur.
- `extension/src/sidepanel/PostmanTab.tsx` — İstifadə qaydası, siyahı, redaktə forması, cavab (JsonTree, resize olunan qutu).
- `extension/src/sidepanel/PostmanButton.tsx` — ✈ düyməsi (Network + Saxlanmışlar).
- `extension/src/background/postman.ts` → `scriptExpression` — R13 skript + `{{ad}}` + fetch bir `Runtime.evaluate`-də.
- `extension/src/background/token.ts` — 🔑 token axtarışı (header / storage / IndexedDB / cookie), seçim, tətbiq.

## Açıq suallar
- ❓ Yoxdur

### Geniş pəncərə — split görünüş (2.9.0)
Panel ayrıca pəncərədə və en ≥ 900px olanda (D6, "Network" / "Saxlanılanlar" tabları ilə eyni `useSplitLayout`): siyahı (modullar, qruplar, qrupsuz API-lər) solda qalır, API-yə klik onun formasını **sağ paneldə** açır; sətir mavi ilə seçili görünür. Ara xətt sürüşdürülür (en yadda qalır), ✕ və ya eyni sətrə ikinci klik bağlayır. Dar pəncərədə / yan paneldə forma əvvəlki kimi sətrin altında açılır.

## R17 — Case qrupları (2.10.0)
Bir API-nin bir neçə dəyəri müxtəlif variantlarla dəyişirsə (məs. `applicationType` və region), hər dəyər üçün ayrıca **case qrupu** yaradılır:
- Formada ilk siyahı əvvəlki kimi "🗂 Case"-dir (`cases` / `caseId`); altında **＋ Case qrupu** yeni adlı siyahı yaradır (`caseSets[]: {id, name, cases, caseId}`) və onun dialoqunu açır.
- Hər qrupun öz dropdown-u və ⚙ dialoqu var; dialoqda qrupun adı dəyişdirilir, **🗑 Qrupu sil** təsdiqlə silir. Case-lər, ⧉ kopya, 📋 Array-dan əlavə et — ilk siyahıdakı kimi.
- Göndərəndə (Send və ▶) bütün qruplardan seçilən case-lərin dəyərləri birləşdirilir (`shared/cases.ts` → `caseData`): ilk siyahı, sonra qruplar sırası ilə; eyni açar olsa sonrakı qrupun dəyəri götürülür. Skriptdə hamısı `data`-dadır.
- Sətirdəki mavi nişan və ▶ addım adı seçilənlərin adlarını `Qeydiyyat · Bakı` kimi göstərir.
- Export / import `caseSets`-i daşıyır; səhv qrup atılır, fayl yox. Köhnə məlumat / fayllar (yalnız `cases`) dəyişmədən işləyir.

### Forma tab-lar şəklində (2.11.0)
API forması çox hissəli olduğu üçün (URL, header, body, case, skript) Postman kimi bölünür:
1. **Sorğu sətri** (həmişə yuxarıda): method · URL · Send · 💾 (vəziyyəti saxla) · ↺ (saxlanılana qaytar).
2. **Seçilmiş case-lər:** case-i olan hər siyahının kiçik dropdown-u — göndərilən dəyəri dəyişdiyi üçün tab-da gizlədilmir; seçilən mavi görünür, üzərinə gələndə `{{açar}} = dəyər`.
3. **Tab-lar:** Body (default; JSON səhvdirsə ⚠) · Headers N · Case-lər N (case siyahılarının redaktəsi, 🗑, ⚙, ＋ Case qrupu) · 🧩 Skript ● (skript varsa yaşıl nöqtə; yerində redaktor: Sorğudan əvvəl / Cavabdan sonra, Tab → 2 boşluq, 300 ms sonra saxlanılır; ⤢ Böyüt — iki tab-lı popup). Son seçilən tab `localStorage`-da (`apilens.postmanTab`) qalır və növbəti API-də də açılır.
4. **Cavab:** `✓ 200 OK · ms → göndərilən URL`, skript xətası qutusu, sonra tab-lar Body · Headers N · Log N (xəta olanda Log qırmızı).
