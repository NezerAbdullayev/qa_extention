# F-014 — Formu avtomatik doldurmaq ("Doldur" tab-ı)

**Status:** 🧪 Test · **Mərhələ:** v0.3 · **Versiya:** 2.16.0

## Niyə
Uzun formaları (məs. "Obyektin Qeydiyyatı" — 5 addım, çoxlu dropdown) hər test üçün əl ilə doldurmaq vaxt aparır və səhvə açıqdır. Sahələri bir dəfə seçib dəyərləri saxlamaq, sonra bir kliklə doldurmaq lazımdır.

## İstifadəçi hekayəsi
> **QA** kimi, **formanın sahələrini seçib test dəyərləri ilə dəst kimi saxlamaq və bir kliklə doldurmaq** istəyirəm ki, **eyni formanı hər dəfə əl ilə doldurmayım**.

## Yeri
Panelin **5-ci tab-ı — "Doldur"**: Network · Saxlanmışlar · State · Postman · **Doldur**. Həmişə görünür (State kimi yalnız local səhifədə yox). Brauzerin **aktiv tab-ı** ilə işləyir (Postman-ın Send-i kimi).

## Qaydalar

### D1 — Sahə seçmək (🎯)
- **🎯 Sahə seç** → səhifədə siçanın altındakı sahə mavi çərçivə ilə işıqlanır, başlığı yanında görünür; klik → dəstə əlavə olunur, sahənin yanında nömrə çıxır.
- Seçim zamanı kliklər saytın özünə **çatmır** (dropdown açılmır, düymə basılmır).
- **Esc / Enter** və ya paneldə **✓ Bitir** → seçim bitir. Sahələr **hazırkı dəyərləri ilə** götürülür.
- Eyni sahə ikinci dəfə seçilsə, təkrar əlavə olunmur — dəyəri yenilənir. Başlığı fərqli olan iki sahə səhifədə eyni yerdə olsa da (addımlı formalarda belə olur) **fərqli** sahədir.
- **Düyməyə** klik (məs. «Növbəti») → dəstə **⏭ addım** kimi düşür (D9).

### D2 — Hamısını götür (⤓)
- Formadakı **dolu** bütün sahələr dəyərləri ilə birlikdə götürülür (səhifədəki sıra ilə): **seçilmiş dəstin sonuna** əlavə olunur (eyni sahə — dəyəri yenilənir); dəst yoxdursa yeni dəst yaranır (2.17.0; əvvəl həmişə yeni dəst idi). Təzə dəst üçün əvvəl ＋.
- Parol sahəsi götürülür, amma **gizli** işarələnir: paneldə `•••` görünür, ⬇ Export-a düşmür.
- Bağlı (disabled) və yalnız oxunan mətn sahələri (məs. serverdən gələn VÖEN) götürülmür.

### D3 — Sahə necə tanınır
Hər sahə üçün saxlanılır: **başlıq** (label, `aria-label`, yaxud sahədən əvvəlki ən yaxın mətn — məs. «Obyektin adı»), eyni başlıqlılar arasında sırası, `name`, `id`, `placeholder`, CSS yolu. Doldurarkən bu sıra ilə axtarılır; tapılmayan sahə **⚠ tapılmadı** olur, qalanlar doldurulur.

### D4 — Sahə növləri
| Növ | İşarə | Necə doldurulur |
|---|---|---|
| Mətn / rəqəm / textarea | ✎ | Dəyər yazılır, `input` + `change` göndərilir (React / Angular görür) |
| Tarix | 📅 | Mətn kimi yazılır + Enter; `type=date` sahədə `dd.mm.yyyy` → `yyyy-mm-dd` |
| `<select>` | ▾ | Variant **mətninə** (sonra `value`-suna) görə seçilir |
| Açılan siyahı (Ant Design, MUI, PrimeReact, react-select, `role=combobox`…) | ▾ | Siyahı açılır, variantlar 1.5 s-ə qədər gözlənilir, mətnə görə klik; tapılmasa və axtarış sahəsi varsa — dəyər yazılıb yenə axtarılır |
| Checkbox / radio | ☑ | `true` / `false` — lazım olanda klik |
| Bağlı sahə | — | Toxunulmur (**⊘ bağlıdır**) |

- Sahələr **siyahı sırası ilə** doldurulur.
- **API-dən dolan siyahılar (2.18.1):** doldurma başlayanda səhifənin fetch / XHR sorğuları sayılır. Dropdown açılmazdan əvvəl, açılandan sonra və seçimdən sonra **açıq sorğu qalmayana qədər** gözlənilir (≤ 6–10 s; 15 s-dən köhnə sorğu — long poll — sayılmır). Spinner görünürsə, o da gözlənilir. Asılı dropdown (tip → məkanın növü) əvvəlkinin sorğusu bitəndən sonra açılır. Axtarışlı siyahıda dəyər yazılır, axtarış sorğusu gözlənilir.
- **Ant Design istənilən prefikslə** tanınır (`ConfigProvider prefixCls`: `.ant-select`, `.vis-select` …; tarix — `*-picker-input`). Ant-ın görünməyən (0×0) `role=option` siyahısı nəzərə alınmır.
- **Variant tapılmayanda** sətrin altında siyahının nə göstərdiyi yazılır: *"Gələn variantlar: …"* və ya *"Siyahı boş qaldı"* — yazılış fərqini yüklənməmə ilə qarışdırmamaq üçün.

### D5 — Dəstlər
- Dəst = ad + sahələr (başlıq, növ, dəyər). Bir sayt üçün bir neçə dəst ola bilər («Torpaq · Siyəzən», «Daşınmaz · Bakı»).
- Dəst **sayta (origin)** bağlıdır: yalnız həmin saytın səhifəsində görünür.
- ＋ yeni dəst, ad dəyişmək, ⧉ kopyalamaq, 🗑 silmək (təsdiqlə). Dəyər, sahə silmə (✕), sıra (**⠿ sürükləmə** və ya ↑, 2.17.1) — dərhal yadda qalır.
- Dəstlər daimi saxlanılır (IndexedDB `settings` → `fillSets`), panel / brauzer bağlananda itmir.

### D6 — Generatorlar
Dəyərin içində, hər doldurmada yenidən hesablanır:
| Yazı | Nəticə |
|---|---|
| `{{random.number:4}}` | 4 rəqəmli təsadüfi ədəd (`4821`) |
| `{{random.voen}}` | 10 rəqəm |
| `{{random.text:6}}` | 6 hərf |
| `{{random.pick:Bakı\|Gəncə}}` | siyahıdan biri |
| `{{today}}` / `{{today:+3}}` | bugün / 3 gün sonra (`dd.mm.yyyy`) |
Məs. `Test obyekti {{random.number:3}}`. Tanınmayan `{{…}}` olduğu kimi qalır.

### D7 — Nəticə
`✓ 4 / 4 dolduruldu · 1.2 s`; hər sətirdə ✓ və ya səbəb (⚠ tapılmadı, ⊘ bağlıdır, ⚠ variant tapılmadı). Başlığa klik → sahə səhifədə göstərilir (scroll + işıqlanma).

### D8 — Təhlükəsizlik
- Extension formu özü göndərmir: yalnız istifadəçinin dəstə **⏭ addım** kimi əlavə etdiyi düymələri basır (D9). «Qeydiyyata al» kimi son düymə dəstə əlavə olunmamalıdır — izahda yazılır.
- Skript saytın səhifəsində DevTools konsolu kimi işləyir (Postman / Watch ilə eyni `chrome.debugger` yolu, yeni icazə yoxdur); qısa müddət "debugging" zolağı görünə bilər.

### D10 — ⬇ Export / ⬆ Import (2.18.0)
- Dəst sətrində **⬇** seçilmiş dəsti `<ad>_<tarix>.apilens-fill.json` faylı kimi yükləyir; **⬆** fayldakı dəstləri **açıq olan sayta** əlavə edir (həmkarın hostu fərqli ola bilər — məs. test / localhost).
- Faylda: dəstin adı, harada yaradıldığı (məlumat üçün), hər sahənin başlığı, növü, dəyəri (generatorlar olduğu kimi), axtarış əlamətləri, ⏭ addımlar.
- **Parollar fayla düşmür:** `type=password` sahə və başlığı parol / şifrə / token / secret / PIN / CVV olan sahələrin dəyəri boş yazılır; toast neçəsinin boş qoyulduğunu deyir.
- Ad təkrarlananda «Ad (2)»; səhv fayl → qırmızı toast, heç nə əlavə olunmur; səhv sahələr atılır, fayl yox.

### D9 — Çox addımlı forma (2.17.0)
- Dəstdə sahələrin arasında **⏭ addım** ola bilər: 🎯 rejimində düyməyə klik (sayt klikə reaksiya vermir) → `kind: 'click'`, başlığı düymənin mətni. Eyni adlı düymə hər addımda ayrıca addımdır (birləşmir).
- Yazma axını: addım 1-i doldurun → ⤓ → 🎯 «Növbəti» → Esc → özünüz «Növbəti» basın → addım 2-ni doldurun → ⤓ → …
- **▶ Doldur:** sahələr → düyməni basır → səhifə **sakitləşənə qədər** gözləyir (DOM 400 ms dəyişmir, ≤ 6 s) → növbəti addımın sahələri (görünənə qədər ≤ 4 s gözlənilir) → …
- Addım **yeni səhifə yükləyirsə** (adi keçid, SPA deyil) — yüklənmə gözlənilir (≤ 10 s), qalan sahələr yeni səhifədə doldurulur.
- Düymə tapılmırsa / bağlıdırsa → ⚠ / ⊘, növbəti sahələr yenə cəhd olunur.

## Mərhələlər
1. **Bu versiya (2.16.0):** D1–D8 — seçmək, hamısını götürmək, mətn / tarix / select / açılan siyahı / checkbox, dəstlər, generatorlar.
2. **2.17.0:** çox addımlı forma (D9) ✅. **2.17.1:** sahələrin sırasını ⠿ ilə sürükləmək ✅. **2.18.0:** dəstlərin ⬇ Export / ⬆ Import-u (D10) ✅.
3. **Kənarda:** iframe içindəki formalar, fayl yükləmə sahəsi.

## Qəbul meyarları
- [x] "Doldur" 5-ci tab kimi həmişə görünür
- [x] 🎯 ilə sahələr seçilir, səhifə klikə reaksiya vermir, Esc bitirir
- [x] ⤓ dolu sahələri yeni dəst kimi götürür (bağlı və readonly olmadan)
- [x] ▶ Doldur mətn, tarix, select, açılan siyahı, checkbox sahələrini doldurur; React formu dəyəri görür
- [x] Səhifə yeniləndikdən sonra da sahələr başlığa görə tapılır
- [ ] Tapılmayan / bağlı / variantı olmayan sahə səbəbi ilə göstərilir, qalanlar doldurulur
- [x] Generatorlar hər dəfə yeni dəyər verir
- [x] Dəstlər sayta bağlıdır və daimi saxlanılır
- [ ] Real layihədə ("Obyektin Qeydiyyatı") yoxlanıldı

## Texniki qeydlər
- `public/fill-inject.js` — səhifədə işləyən kod (`window.__apiLensFill`: `pick`, `finish`, `capture`, `fill`, `locate`). Background onu `Runtime.evaluate` ilə yeridir (`background/fill.ts`), recorder / watcher-in debugger sessiyası varsa onu işlədir, yoxdursa qoşulub ayrılır. Seçim davam etdikcə sessiya açıq qalır.
- `shared/fillValues.ts` — generatorlar.
- `sidepanel/FillTab.tsx` — tab-ın UI-ı.
- Tiplər: `FillField`, `FillSet`, `FillResult` (`shared/types.ts`).

## Açıq suallar
- ❓ Layihədəki formanın UI kitabxanası (Ant Design / MUI / …) — açılan siyahılar real formada yoxlanmalıdır.
