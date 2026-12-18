# F-013 — Case-lərin avtomatik yoxlanması

**Status:** 📝 Spec · **Mərhələ:** v0.3 · **Əsas:** [F-011](F-011-request-replay.md) (R16 case-lər, R17 case qrupları, R13 skriptlər)

## Niyə
Bir API-nin bir neçə case qrupu var (məs. ərizə növü, region). İndi hər kombinasiyanı əl ilə dropdown-dan seçib Send basmaq və cavabı gözlə yoxlamaq lazımdır. Kombinasiyalar çoxaldıqca bu həm uzun çəkir, həm də səhvə açıqdır.

## İstifadəçi hekayəsi
> **QA** kimi, **bir API-nin seçdiyim case-lərinin bütün hallarını bir kliklə göndərib, hər birinin gözlənilən nəticəni verib-vermədiyini görmək** istəyirəm ki, **regressiyanı tez və əksik qoymadan yoxlayım**.

## Terminlər (bu sənəddə)
| İstifadəçinin dili | Bu sənəddə | Koddakı adı | Nümunə |
|---|---|---|---|
| **Case** | **Case** — dropdown-u olan siyahı | ilk siyahı `cases`, qalanları `caseSets[]` | «Ərizə növü», «Region» |
| **Hal** | **Hal** — case-in içindəki bir variant | `PostmanCase` | «Qeydiyyat», «Bakı» |
| — | **Kombinasiya** — hər seçilmiş case-dən bir hal, bir sorğu | — | «Qeydiyyat · Bakı» |

## Qaydalar

### T1 — Hansı case-lər yoxlanılır
- API-də **2 və ya daha çox** case olanda istifadəçi hansılarının yoxlanacağını seçir (hər case-in yanında ☑). Tək case-də də işləyir.
- Seçilməyən case **sabit qalır**: onun dropdown-da seçilmiş halı hər kombinasiyada istifadə olunur (bax: açıq sual S3).

### T2 — Bütün hallar birləşdirilir (kombinasiya)
- Seçilmiş case-lərin **aktiv halları bir-birinə vurulur**: 1-ci case-də 4 hal, 2-ci case-də 2 hal varsa → **4 × 2 = 8 kombinasiya = 8 sorğu**.
- Sıra: birinci case xarici dövr, sonuncu daxili dövrdür:
  `Qeydiyyat·Bakı, Qeydiyyat·Gəncə, Dəyişiklik·Bakı, Dəyişiklik·Gəncə, …`
- Eyni açar iki case-də olarsa, sonrakı case-in dəyəri götürülür (R17-dəki indiki qayda).

### T3 — Halları söndürmək
- Hər halın yanında açar (☑ / ☐): söndürülmüş hal yoxlamaya **daxil olmur**, amma silinmir və dropdown-da əvvəlki kimi seçilə bilir.
- Nümunə: 1-ci case-də 10 hal var, yalnız 3-ü aktivdir; 2-ci case-də 2 hal → **3 × 2 = 6 kombinasiya**.
- Hamısı söndürülmüş case seçilə bilməz (say 0 olur), "🧪 Yoxla" düyməsi passiv olur və səbəb yazılır.
- Seçimlər (☑ case-lər, ☑ hallar) API ilə birlikdə saxlanılır və Export / Import-a daxildir.

### T4 — Gözlənilən nəticə
Hər **halın** ⚙ pəncərəsində kod yazmadan doldurulan "Gözlənilən nəticə" bölməsi:

| Yoxlama | Şərtlər | Nümunə |
|---|---|---|
| Status | dəqiq kod, `2xx` / `4xx` / `5xx` | `200`, `2xx`, `400` |
| Cavabdakı sahə (JSON yolu) | `=`, `≠`, `var`, `yoxdur`, `ehtiva edir`, `>`, `<` | `data.status = ACTIVE`, `items.length > 0` |
| Müddət | `<` ms | `< 2000` |

- Dəyərdə `{{açar}}` işlədilə bilər: `data.type = {{applicationType}}`.
- Kombinasiyanın yoxlamaları = **onu təşkil edən halların yoxlamalarının hamısı** (hamısı keçməlidir).
- Heç bir halda status yazılmayıbsa → **`2xx`** gözlənilir.
- Mürəkkəb yoxlama üçün post-skriptdə `check('ad', şərt)` — nəticə cədvəldə ayrıca sətir kimi görünür; `check` olmayan köhnə skriptlər dəyişmədən işləyir.

### T5 — İşlətmə
- API formasında **🧪 Yoxla (8)** düyməsi; mötərizədə kombinasiyaların sayı, üzərinə gələndə hesablama: `Ərizə növü 4 × Region 2 = 8`.
- Sorğular **ardıcıl** gedir (Send kimi, aktiv tab-ın səhifəsindən, eyni token qaydaları ilə). Hər kombinasiya API-nin pre / post skriptlərini işlədir; `vars` sorğudan sorğuya ötürülür (▶ kimi).
- Uğursuz kombinasiyada **dayanmır**, davam edir; **■** ilə əl ilə dayandırılır.
- Çox kombinasiya: **50-dən çoxdursa** təsdiq soruşulur, **500** maksimumdur (bax: S4).
- Göndərmə zamanı dropdown-lardakı seçim **dəyişmir**.

### T6 — Nəticə
```
🧪 6 / 8 keçdi · 3.4 s                                  [ ■ ]  [ Yalnız ✗ ]
✓ Qeydiyyat · Bakı           200 · 312 ms
✓ Qeydiyyat · Gəncə          200 · 280 ms
✗ Ləğv · Bakı                data.status: gözlənilən CANCELLED · gələn PENDING
✗ Ləğv · Gəncə               status: gözlənilən 2xx · gələn 500
```
- Sətrə klik → həmin kombinasiyanın göndərilən sorğusu, cavabı, log-u və hər yoxlamanın ✓ / ✗ siyahısı.
- "Yalnız ✗" filtri; nəticəni **⬇ JSON / CSV** kimi yükləmək (bax: S6).

## ⚠️ Risk
Yoxlama **real sorğu göndərir**. Yaradan / silən / ödəniş edən API-lərdə hər kombinasiya həqiqətən məlumat dəyişir — bu cür API-lər test mühitində yoxlanmalıdır. 🧪 düyməsinin izahında bu yazılır.

## Qəbul meyarları
- [ ] 2+ case olan API-də yoxlanacaq case-ləri seçmək olur
- [ ] Seçilmiş case-lərin aktiv halları vurulur (4 × 2 = 8), say düymədə görünür
- [ ] Halı söndürmək olur; söndürülən yoxlamaya düşmür, dropdown-da qalır
- [ ] Halda gözlənilən status / sahə / müddət yazmaq olur; boşdursa `2xx`
- [ ] 🧪 bütün kombinasiyaları ardıcıl göndərir, uğursuzda davam edir, ■ dayandırır
- [ ] Nəticə: `N / M keçdi`, hər sətirdə ✓ / ✗ və səbəb; sətrə klik cavabı açır
- [ ] Seçimlər və gözlənilən nəticələr saxlanılır, Export / Import-a daxildir; köhnə fayllar işləyir
- [ ] Skriptdə `check()` nəticəsi cədvəldə görünür

## Texniki qeydlər
- **Məlumat:** `PostmanCase` → `testOff?: boolean`, `expect?: CaseExpect`; ilk siyahı üçün `PostmanItem.casesTest?: boolean`, `PostmanCaseSet.test?: boolean`. Hamısı istəyə bağlıdır → köhnə məlumat və fayllar dəyişmədən işləyir.
- `CaseExpect = { status?: string; fields?: { path: string; op: '=' | '!=' | 'exists' | 'missing' | 'contains' | '>' | '<'; value?: string }[]; maxMs?: number }`.
- Kombinasiyalar `shared/cases.ts`-də (`caseCombos(item)`), hər kombinasiya üçün `caseData` eyni qaydada qurulur.
- Göndərmə `runStep` (R13) ilə, `data` = kombinasiyanın dəyərləri; yoxlama nəticəsi skript kontekstində `check()` ilə toplanır, qalan yoxlamalar background-da `res` üzərində hesablanır.
- Nəticə `postmanRuns` kimi yaddaşda saxlanılır, panelə broadcast olunur.
- Export maskalanması (2.12.2) gözlənilən dəyərlərə də tətbiq olunur.
- Versiya: orta dəyişiklik → **2.16.0**.

## Açıq suallar
- ❓ **S1 — Status ziddiyyəti:** bir kombinasiyanın iki halı fərqli status gözləyirsə (məs. «Ləğv» → `400`, «Bakı» → `2xx`). Təklif: **`2xx`-dan fərqli yazılmış status üstündür**; iki fərqli xüsusi status varsa, kombinasiya göndərilmir, "⚠ ziddiyyət" kimi göstərilir.
- ❓ **S2 — Gözlənilən nəticə harada:** hər halda (təklif, yuxarıdakı T4) və ya hər kombinasiya üçün ayrıca? (8 kombinasiyanı ayrı-ayrı doldurmaq çox işdir, ona görə hal üzrə təklif olunur.)
- ❓ **S3 — Seçilməyən case:** dropdown-da seçilmiş hal ilə göndərilsin (təklif) və ya heç dəyəri qoyulmasın?
- ❓ **S4 — Limit:** 50-dən çoxda təsdiq, 500 maksimum — uyğundurmu?
- ❓ **S5 — Qrupun ▶-si:** qrup işləyəndə hər API öz case yoxlamalarını da işlətsin, yoxsa ▶ əvvəlki kimi yalnız seçilmiş case ilə getsin, 🧪 isə ayrıca olsun (təklif)?
- ❓ **S6 — Nəticə saxlanılsın?** Panel bağlananda itsin (təklif, yalnız ⬇ ilə saxlanılır), yoxsa son nəticə API ilə birlikdə daimi qalsın?
