# F-014 — Formu avtomatik doldurmaq ("Doldur" tab-ı)

**Status:** 🔵 Hazırlanır · **Mərhələ:** v0.3 · **Versiya:** 2.16.0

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
- Eyni sahə ikinci dəfə seçilsə, təkrar əlavə olunmur — dəyəri yenilənir.

### D2 — Hamısını götür (⤓)
- Formadakı **dolu** bütün sahələr dəyərləri ilə birlikdə **yeni dəst** kimi götürülür (səhifədəki sıra ilə).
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

- Sahələr **siyahı sırası ilə**, aralarında qısa fasilə ilə doldurulur — asılı dropdown-lar (məs. tip → məkanın növü) yüklənməyə vaxt tapır.

### D5 — Dəstlər
- Dəst = ad + sahələr (başlıq, növ, dəyər). Bir sayt üçün bir neçə dəst ola bilər («Torpaq · Siyəzən», «Daşınmaz · Bakı»).
- Dəst **sayta (origin)** bağlıdır: yalnız həmin saytın səhifəsində görünür.
- ＋ yeni dəst, ad dəyişmək, ⧉ kopyalamaq, 🗑 silmək (təsdiqlə). Dəyər, sahə silmə (✕) — dərhal yadda qalır.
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
- Extension **heç vaxt** forma göndərmir, "Növbəti" / "Qeydiyyata al" kimi düymələri basmır — yalnız sahələri doldurur.
- Skript saytın səhifəsində DevTools konsolu kimi işləyir (Postman / Watch ilə eyni `chrome.debugger` yolu, yeni icazə yoxdur); qısa müddət "debugging" zolağı görünə bilər.

## Mərhələlər
1. **Bu versiya (2.16.0):** D1–D8 — seçmək, hamısını götürmək, mətn / tarix / select / açılan siyahı / checkbox, dəstlər, generatorlar.
2. **Sonra:** çox addımlı forma (▶▶ Hamısını doldur — «Növbəti» ilə addım-addım), sahələrin sırasını sürükləmək, dəstlərin Export / Import-u.
3. **Kənarda:** iframe içindəki formalar, fayl yükləmə sahəsi.

## Qəbul meyarları
- [ ] "Doldur" 5-ci tab kimi həmişə görünür
- [ ] 🎯 ilə sahələr seçilir, səhifə klikə reaksiya vermir, Esc bitirir
- [ ] ⤓ dolu sahələri yeni dəst kimi götürür (bağlı və readonly olmadan)
- [ ] ▶ Doldur mətn, tarix, select, açılan siyahı, checkbox sahələrini doldurur; React formu dəyəri görür
- [ ] Səhifə yeniləndikdən sonra da sahələr başlığa görə tapılır
- [ ] Tapılmayan / bağlı / variantı olmayan sahə səbəbi ilə göstərilir, qalanlar doldurulur
- [ ] Generatorlar hər dəfə yeni dəyər verir
- [ ] Dəstlər sayta bağlıdır və daimi saxlanılır
- [ ] Real layihədə ("Obyektin Qeydiyyatı") yoxlanıldı

## Texniki qeydlər
- `public/fill-inject.js` — səhifədə işləyən kod (`window.__apiLensFill`: `pick`, `finish`, `capture`, `fill`, `locate`). Background onu `Runtime.evaluate` ilə yeridir (`background/fill.ts`), recorder / watcher-in debugger sessiyası varsa onu işlədir, yoxdursa qoşulub ayrılır. Seçim davam etdikcə sessiya açıq qalır.
- `shared/fillValues.ts` — generatorlar.
- `sidepanel/FillTab.tsx` — tab-ın UI-ı.
- Tiplər: `FillField`, `FillSet`, `FillResult` (`shared/types.ts`).

## Açıq suallar
- ❓ Layihədəki formanın UI kitabxanası (Ant Design / MUI / …) — açılan siyahılar real formada yoxlanmalıdır.
