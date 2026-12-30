# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/) · Versiya: [SemVer](https://semver.org/)

## [2.23.1] — 2026-12-30
### Changed
- F-014: "Avto-doldurma" tab-ının adı **"AvtoTest"** oldu.

## [2.23.0] — 2026-12-30
### Removed
- F-003: **"Saxlanmışlar" tab-ı** və Network sətrindəki "Yadda saxla" düyməsi çıxarıldı (istifadəçi qərarı). Əvvəl saxlanmış API-lər bazada (`savedApis`) qalır, amma göstərilmir. Network-də ⇄ Müqayisə və ✈ Postman eyni qalır.

## [2.22.0] — 2026-12-29
### Added
- F-014 Avto-doldurma: **📁 qovluqlar** (D15) — bir qovluqda bir neçə dəst; sürükləməklə və ya dəstin içindəki siyahıdan köçürülür. Qovluq bütöv Export olunur, Import qovluğu bərpa edir.
- Dəst siyahısında hər dəstin öz ▶ düyməsi, son nəticəsi (✓ 7/7) və 6 dəstdən sonra axtarış.

### Changed
- Tab iki görünüşə bölündü: dəstlərin siyahısı və açılmış dəst (addımlar bütün hündürlükdə). ↑ / ✕ / ⠿ yalnız sətrin üzərinə gələndə görünür, nəticə addım nömrəsinin yerində göstərilir.

### Fixed
- Bir faylda bir neçə dəst Import ediləndə bəzisi itə bilərdi — yazmalar indi növbə ilə gedir.

## [2.21.5] — 2026-12-29
### Fixed
- Tab-lar başlığın altında sabit qaldı: REC sətri və "Yazılır: …" indi tab-ların **altındadır** — Network-ə qayıdanda tab-lar aşağı düşmür.

## [2.21.4] — 2026-12-29
### Changed
- F-014: "Doldur" tab-ının adı **"Avto-doldurma"** oldu; ▶ Doldur düyməsi eyni qalır. Dar paneldə sığmayan tab növbəti sətrə keçir.

## [2.21.3] — 2026-12-29
### Fixed
- F-014 Doldur: klikləyəndə içində **öz sahələri açılan** sahə («Ünvan» → Bina, Blok, Mənzil …) oxunmurdu və doldurulmurdu. İndi ⤓, 🎯 və ⏺ içəridəki sahələri götürür («Ünvan › Bina»), ▶ paneli özü açıb doldurur və bağlayır (D14). Bu sahələr olan köhnə dəstlər yenidən yazılmalıdır.

## [2.21.2] — 2026-12-24
### Fixed
- F-014 Doldur: ⏺ ilə yazılmış dəst başqa müraciətdə **köhnə müraciətin URL-inə** (`task-id`, `reg-number`) qayıdırdı. İndi addımın yolu dəstdən, nömrələr açıq olan səhifədən götürülür; nömrə açıq səhifədə yoxdursa, heç yerə keçmir və müraciəti açmağı xahiş edir (D13).

### Changed
- 📄 sətri yolun sonunu göstərir (nömrələrsiz); tam URL — üzərinə gələndə.

## [2.21.1] — 2026-12-24
### Fixed
- F-014 Doldur: **serverdə axtarışlı dropdown** (rəqəm yazılır → API sorğusu → gələn variant seçilir) təkrarlananda dolmurdu — axtarışa rəqəm yox, variantın adı yazılırdı. İndi ⏺ yazılan mətni də saxlayır (🔍 sahəsi, dəyişmək olar), ▶ onu yazıb cavabı gözləyir və variantı seçir (D12).

## [2.21.0] — 2026-12-24
### Added
- F-014 Doldur: **⏺ Yaz / ⏹ Bitir və saxla** (D11) — saytda edilən hər şey (sahələr, siyahı seçimləri, düymələr, kliklənən kartlar) addım-addım yazılır və yeni dəst kimi saxlanılır. Hər addımın URL-i ayrı olan formalarda da kəsilmir; dəstdə addımlar 📄 URL-ə görə ayrılır.
- ▶ Doldur yazılmış dəstdə əvvəl başlanğıc səhifəni açır, URL dəyişən addımda növbəti səhifəni gözləyir; açılmasa orada dayanır və səbəbi göstərir.

### Changed
- 🎯 ilə `role="tab"` və `role="menuitem"` elementləri də ⏭ addım kimi seçilir; yalnız ikonu olan düymənin adı ikondan götürülür.
- Parolu boş olan sətir doldurulmur ("Parol yazılmayıb") — əvvəl sahəni boşaldırdı.

## [2.20.0] — 2026-12-24
### Added
- **F-014 "Doldur" tab-ı istifadəçi qərarı ilə geri qaytarıldı** — 2.18.1-dəki halı ilə (sahə seçmək / doldurmaq, dəstlər, ⏭ addımlar, ⠿ sürükləmə, ⬇ ⬆ Export / Import, API gözləməsi). Panel yenə 5 tab-dır.

## [2.19.0] — 2026-12-21
### Removed
- **F-014 "Doldur" tab-ı (2.16.0–2.18.1) istifadəçi qərarı ilə ləğv olundu** — tab, sahə seçmək / doldurmaq, dəstlər, ⏭ addımlar, ⠿ sürükləmə, ⬇ ⬆ Export / Import, API gözləməsi ilə birlikdə. Panel yenə 4 tab-dır (Network · Saxlanmışlar · State · Postman). Kod: commit-lər `bf87aa2` … `05321a1`.

## [2.18.1] — 2026-12-18
### Fixed
- F-014 Doldur: **API-dən dolan dropdown-lar seçilmirdi** — variantlar 1.5 s-dən gec gələndə "tapılmadı" sayılırdı. İndi səhifənin API sorğuları bitənə qədər gözlənilir (açmazdan əvvəl, açandan sonra, seçimdən sonra); asılı dropdown-lar və serverdə axtarış da işləyir.
- Ant Design-ın prefiksi dəyişdirilmiş layihələrdə (`vis-select`, `vis-picker` …) dropdown və tarix sahələri tanınmırdı.

### Added
- Variant tapılmayanda sətrin altında siyahıda gələn variantlar (və ya "siyahı boş qaldı") göstərilir.

## [2.18.0] — 2026-12-18
### Added
- F-014 Doldur: dəstin **⬇ Export / ⬆ Import**-u — həmkara fayl kimi göndərmək; import açıq olan sayta əlavə olunur. Parollar və digər gizli dəyərlər fayla düşmür.

### Fixed
- ⠿ sürükləmə bəzən sırasını dəyişmirdi (sürüklənən sətir React yenilənənə qədər unudulurdu).

## [2.17.1] — 2026-12-18
### Added
- F-014 Doldur: sahələrin doldurma sırasını **⠿ ilə sürükləyib** dəyişmək (↑ da qalır).

## [2.17.0] — 2026-12-18
### Added
- F-014 Doldur: **çox addımlı forma** — 🎯 ilə «Növbəti» kimi düyməni seçmək dəstə **⏭ addım** əlavə edir; ▶ Doldur sahələri doldurur, düyməni basır, növbəti ekranı (və ya yeni səhifəni) gözləyib davam edir.
- Parol sahələri dəstdə gizli göstərilir.

### Changed
- ⤓ Hamısını götür seçilmiş dəstə əlavə edir (addım-addım yazmaq üçün); dəst yoxdursa yenisini yaradır.

### Fixed
- Başlığı fərqli, amma səhifədə eyni yerdə olan sahələr (addımlı formalar) bir-birinin yerinə yazılmır.

## [2.16.0] — 2026-12-18
### Added
- F-014 **"Doldur" tab-ı** (5-ci tab): 🎯 ilə səhifədə sahələri seçmək və ya ⤓ ilə formadakı bütün dolu sahələri götürmək; dəyərlər sayta bağlı **dəstlər** kimi daimi saxlanılır; **▶ Doldur** mətn, tarix, select, açılan siyahı (Ant Design, MUI, PrimeReact…) və checkbox sahələrini doldurur. Generatorlar: `{{random.number:4}}`, `{{random.voen}}`, `{{today}}` və s. Form göndərilmir, düymələr basılmır.

## [2.15.2] — 2026-12-17
### Changed
- F-011 Postman: 2.15.1 ləğv olundu — **qrupsuz** sorğular yenə panel bağlananda silinir, qrupdakılar daimi qalır.

## [2.15.1] — 2026-12-17
### Changed
- F-011 Postman: **qrupsuz** sorğular da dəyişiklikləri və 💾 vəziyyəti ilə birlikdə daimi saxlanılır — panel və ya brauzer bağlananda itmir; yalnız 🗑 ilə silinir. Network siyahısı əvvəlki kimi təmizlənir.

## [2.15.0] — 2026-12-17
### Changed
- **Hər tab-ın öz paneli (F-012, 2.13.0) ləğv olundu** — əvvəlki kimi bütün tab-lar üçün bir panel və eyni anda bir qeyd; Send, ▶ və 🔑 aktiv tab-dan işləyir. 2.13.0-dakı ⧉ və service worker düzəlişləri də onunla birlikdə geri qayıtdı. 💾 (2.14.0) və export maskalanması (2.12.2) qalır.

## [2.14.0] — 2026-12-17
### Added
- F-011 Postman: ↺ yanında kiçik **💾** düyməsi — formanın hazırkı vəziyyətini (method, URL, header, body) saxlayır; **↺** artıq ən əvvəlki sorğuya yox, son saxlanılana qaytarır.

## [2.13.0] — 2026-12-17
### Added
- F-012 **Hər tab-ın öz paneli** (Inspect kimi): ikon paneli yalnız həmin tab-da açır / bağlayır; hər tab-ın qeydi, siyahısı, State-i və qrupsuz Postman sorğuları ayrıdır, bir neçə tab eyni anda yazılır. Saxlanmışlar, Postman qrupları və 🔑 token ortaqdır.
- ⧉ hər tab üçün ayrıca pəncərə açır, başlığında saytın adı yazılır; tab bağlananda pəncərə də bağlanır.

### Changed
- Send, ▶ və 🔑 aktiv tab-dan yox, panelin öz tab-ından işləyir.

### Fixed
- ⧉ yadda qalan yer ekrandan kənarda olanda (monitor çıxarılıb) panel itmir — pəncərə standart yerdə açılır.
- Service worker yenidən başlayanda qeyd və ⏹ Stop vəziyyəti itmir.

## [2.12.2] — 2026-12-17
### Fixed
- F-011 Postman ⬇ Export: URL, body və case dəyərlərindəki **parol və tokenlər** faylda `***` olur (əvvəl yalnız header-lər təmizlənirdi); `{{ad}}` dəyərləri saxlanılır, paneldəki sorğu dəyişmir.

## [2.12.1] — 2026-12-17
### Changed
- 🔑 Başlıqdakı token yazısı (mənbə · vaxt · ✕) götürüldü; tokenin müddəti bitəndə **Mövcud Tokeni əldə et** düyməsi qırmızı olur və **"Tokenin müddəti bitib, əldə et"** yazılır.

## [2.12.0] — 2026-12-17
### Changed
- F-011 Postman: **Enable / Disable** düyməsi və "Aktiv" göstəricisi ləğv olundu — **Send** və qrupun **▶**-si həmişə işləyir.

## [2.11.5] — 2026-12-17
### Changed
- 1-ci tab-ın adı **Qeyd → Network** (DevTools / Inspect ilə eyni); izah mətnlərində də yeni ad yazılır.

## [2.11.4] — 2026-12-17
### Changed
- `● REC · N request · ⬇ HAR` sətri yalnız **Qeyd** tab-ında görünür; başqa tab-a keçəndə qeyd arxa planda davam edir.

## [2.11.3] — 2026-12-17
### Changed
- 🔑 Postman tab-ındakı `Authorization: Bearer …` zolağı ləğv olundu; tokenin mənbəyi və vaxtı (`localStorage` · `12-17 14:47-dək`, ✕) başlıqda **Mövcud Tokeni əldə et** düyməsinin sağında görünür, dəyəri isə tooltip-dədir.

## [2.11.2] — 2026-12-17
### Changed
- "Yazılır: host — başlıq" zolağı yalnız **Qeyd** tab-ında görünür; digər tab-larda siyahıya daha çox yer qalır.

## [2.11.1] — 2026-12-09
### Changed
- Postman toolbar (＋ Yeni modul, ＋ Yeni qrup, ⬆ Import, Enable / Disable): pəncərə eni ≤ 500px olanda yazı 2px kiçik (12 → 10px), boşluqlar azalır.
- Panelin bütün scrollbar-ları gizlədildi (scroll işləməyə davam edir).

## [2.11.0] — 2026-12-09
### Changed
- F-011 Postman: API forması **tab-lar** şəklində — yuxarıda həmişə method · URL · **Send** · ↺; altında seçilmiş case-lərin kiçik dropdown-ları (seçilən mavi); sonra tab-lar **Body | Headers N | Case-lər N | 🧩 Skript ●** (yalnız seçilən tab-ın içi görünür, son seçilən tab yadda qalır; JSON səhvdirsə Body-də ⚠). Skript tab-da yerində redaktə olunur (Sorğudan əvvəl / Cavabdan sonra, ⤢ Böyüt — böyük popup). Cavab: `✓ 200 · ms → URL` sətri və tab-lar **Body | Headers N | Log N** (skript xətası olanda Log qırmızı, xəta qutusu yuxarıda).
## [2.10.4] — 2026-12-08
### Changed
- F-011 Postman ▶: bütün addımları ✓ olan iş bitəndən 2 saniyə sonra nəticə paneli (addımlar + vars) özü bağlanır; səhvlə və ya ■ ilə dayanan iş açıq qalır (✕ ilə bağlanır).

## [2.10.3] — 2026-12-08
### Changed
- F-011 Postman 🗂 Case: boş "Case · ⚙ Case əlavə et" sətri artıq görünmür — case siyahıları yalnız **＋ Case qrupu** ilə yaradılır (düymə həmişə görünür). Köhnə ilk siyahıda case varsa, o əvvəlki kimi göstərilir; hamısı silinəndə sətir də itir.

## [2.10.2] — 2026-12-08
### Added
- F-011 Postman 🗂 Case: dropdown-un yanında **🗑** — seçilmiş case-i birbaşa silir (təsdiqlə: "Case silinsin? Bəli / Xeyr"); hər case qrupunda işləyir. Case dropdown-unun eni ən çox 400px.

## [2.10.1] — 2026-12-08
### Changed
- F-011 Postman: API formasında **Headers** bağlı açılır (`▸ Headers · N`, klik ilə açılır); Body həmişə açıq qalır.

## [2.10.0] — 2026-12-08
### Added
- F-011 Postman R17 — **＋ Case qrupu**: bir API-də bir neçə case siyahısı, hər birinin öz adı və dropdown-u (məs. biri `applicationType`, biri başqa body dəyəri üçün). Seçilən bütün case-lərin dəyərləri birlikdə qoyulur (eyni açarda sonrakı qrup üstündür); sətirdə və ▶ addımlarında adlar `A · B` kimi görünür. Qrupun adı dialoqda dəyişdirilir, 🗑 ilə silinir (təsdiqlə). Export / import case qruplarını da daşıyır; köhnə məlumat və fayllar olduğu kimi işləyir.

## [2.9.1] — 2026-12-08
### Added
- F-011 Postman ▶: qrupun işləmə nəticəsi paneli (addımlar + vars) iş bitəndən sonra ✕ ilə bağlanır; vars silinmir, yeni ▶ işə salınanda panel yenidən görünür.

## [2.9.0] — 2026-12-08
### Added
- F-011 Postman: geniş ayrıca pəncərədə (tam ekran, ≥900px) "Qeyd" tabındakı kimi split görünüş — siyahı solda, klik olunan API-nin redaktə forması sağ paneldə açılır (modul / qrup içindəki API-lər daxil). Ara xətt sürüşdürülə bilər, ✕ bağlayır. Yan paneldə əvvəlki kimi sətrin altında açılır.

## [2.8.1] — 2026-12-08
### Fixed
- Postman case-ləri: çox case olanda (məs. 47) daşmalar aradan qaldırıldı — dialoqda case siyahısı sabit hündürlüklü scroll qutusundadır, 6-dan çox case olanda axtarış var; API-dəki case seçimi eni keçmir, dəyərlər ayrıca sətirdə qısaldılır.

## [2.8.0] — 2026-12-08
### Added
- F-011 Postman 🗂 Case-lər: **📋 Array-dan əlavə et** — JSON array yapışdırılır, hər element bir case olur (ad ← `name`, dəyər ← `id`, sahə adları dəyişdirilə bilər; dəyər seçilən açar adı ilə yazılır). Sadə array (`["A","B"]`) da olar. Eyni adlı case atlanır; əlavə olunacaq say əvvəlcədən görünür

## [2.7.1] — 2026-12-08
### Changed
- F-011 Postman: qrupun altındakı **vars** bölməsi default olaraq **bağlı** görünür (başlıqda sayı: "vars · 2"); klik açır, ↺ sıfırla başlıqda qalır

## [2.7.0] — 2026-12-08
### Added
- F-011 Postman: **🗂 Case-lər** (R16) — hər API-nin variantları: formada "Case: [▾] ⚙"; ⚙ popup-da case yaratmaq, ⧉ kopyalamaq, silmək, açar → dəyər yazmaq. Seçilən case-in dəyərləri URL / header / body-də `{{açar}}` yerinə qoyulur (vars-dan üstün), skriptlərdə `data`. Send və ▶ seçilmiş case ilə gedir; API sətrində və ▶ addımlarında case-in adı görünür. Export / Import case-ləri daşıyır

## [2.6.8] — 2026-12-08
### Changed
- F-011 Postman: qrup / modul açılıb-bağlananda gövdə **0.3 san** animasiya ilə sürüşür, ▸ oxu fırlanır; bağlı qrupun içi klaviatura fokusu almır

## [2.6.7] — 2026-12-08
### Changed
- F-011 Postman: qrup başlığında ▶ / ■ düyməsinin sağındakı boşluq 3 qat artırıldı (8 → 24 px) — … düymələrinə təsadüfən basılmasın

## [2.6.6] — 2026-12-08
### Changed
- F-011 Postman: modulların adı başlıqda **BÖYÜK HƏRFLƏRLƏ** göstərilir (yalnız görünüş — ad olduğu kimi saxlanılır)

## [2.6.5] — 2026-12-08
### Added
- Extension ikonu: göy fonda ağ böyüdücü şüşə və içində `</>` (16 / 32 / 48 / 128 px) — toolbar-da, `chrome://extensions`-da. `extension/scripts/make-icons.mjs` ilə yaradılır (kitabxanasız)

## [2.6.4] — 2026-12-08
### Changed
- F-011 Postman: qrup / modul başlığındakı saylar (3, "2 · 5") götürüldü; ▶ yerində qalır, digər düymələr (⬇ 🔑 ＋📁 ＋ ✕) **…** arxasına yığıldı — üzərinə gələndə 0.3 san animasiya ilə açılır, siçan çəkiləndə yığılır

## [2.6.3] — 2026-12-08
### Changed
- F-011 Postman: tab-a girəndə bütün modullar və qruplar **bağlı** görünür (əvvəl açıq idi); başlığa klik açır. ▶ basılan qrup özü açılır

## [2.6.2] — 2026-12-08
### Fixed
- Dark mode: açılan siyahıların (select) seçimləri ağ fonda ağ yazı ilə görünmürdü (qrup pəncərəsində Modul, Postman-da method) — indi bütün siyahılarda yazı qaradır

## [2.6.1] — 2026-12-08
### Fixed
- F-001: panel açılanda qeyd yenə başlamırdı, əgər aktiv tab qeyd oluna bilməyən səhifə idisə (adətən ↻ Reload-dan sonra `chrome://extensions`). İndi panel açıq ikən tab dəyişəndə / səhifə yüklənəndə qeyd özü başlayır (ilk uğurlu başlanğıca qədər). Əvvəlki paneldə basılmış ⏹ (bağlanması işlənməmiş olsa belə) yeni açılışı bloklamır

## [2.6.0] — 2026-12-08
### Added
- F-011 Postman: **📦 Modullar** (R15) — qruplardan yuxarı bölmə: ＋ Yeni modul; içinə ＋📁 ilə qrup, ＋ ilə API (və ya sürükləmə: qrupu modulun ortasına, API-ni modula; Qrupsuz-a atanda qrup moduldan çıxır). Qrup pəncərəsində Modul seçimi. **Modulda ▶ yoxdur**, içindəki qrupların ▶-i var. Modul silinəndə qrupları və API-ləri də silinir (təsdiqlə). 🔑: qrupun tokeni → modulun tokeni → ümumi token. ⬇ Export / ⬆ Import modulu bütöv daşıyır (qruplar + API-lər + skriptlər, tokensiz)

## [2.5.37] — 2026-12-08
### Changed
- F-011 Postman 🧩 Skript: formadakı iki sahə əvəzinə **popup** — iki tab (Sorğudan əvvəl | Cavabdan sonra, skripti olanda yaşıl nöqtə), böyük redaktor (Tab → 2 boşluq), istifadə siyahısı; Yadda saxla / Ctrl+S, Ləğv et / Esc. Formada 🧩 düyməsi və ✓ / – göstəriciləri

## [2.5.36] — 2026-12-08
### Fixed
- F-001: panel açılanda qeyd yenə **avtomatik başlayır**. Səbəb: avto-start yalnız "Qeyd" siyahısı boş olanda işləyirdi; panel bağlananda siyahının silinməsi (3 san gözləmədən sonra) service worker yatanda və ya extension reload olanda baş vermirdi → köhnə siyahı IndexedDB-dən qayıdırdı və avto-start-ı bloklayırdı. İndi yalnız istifadəçinin ⏹ Stop basması (panel bağlanana qədər) avto-start-ı saxlayır

## [2.5.35] — 2026-12-08
### Added
- F-011 Postman: qrupun hündürlüyü dəyişir — açıq qrupun alt kənarını dartıb böyütmək / kiçiltmək olar (içində scroll), iki klik → avtomatik ölçü; ölçü hər qrup üçün yadda qalır

## [2.5.34] — 2026-12-08
### Removed
- F-011 Postman ▶: "Lokal sayt deyil — real məlumat dəyişə bilər. İşlədilsin?" təsdiqi götürüldü — ▶ istənilən saytda dərhal işləyir

## [2.5.33] — 2026-12-08
### Changed
- F-011 Postman 🧩 Skript: izah oxunaqlı edildi — qısa giriş + açılan "Skriptdə nələrdən istifadə etmək olar" siyahısı (`vars`, `{{ad}}`, `req`, `res`, `log`, `stop`, `await` — hər biri izah və nümunə ilə); "Sorğudan əvvəl" və "Cavabdan sonra" sahələrinin altında nə vaxt işlədiyi yazılır

## [2.5.32] — 2026-12-08
### Added
- F-011 Postman: **qrupu paylaşmaq** (R14) — qrup başlığında ⬇ Export qrupu `.apilens.json` faylı kimi yükləyir (API-lər sıra ilə, body və 🧩 skriptlər daxil); toolbar-da ⬆ Import faylı seçib eyni qrupu yaradır (ad təkrarlananda "(2)"). Tokenlər (Authorization, token / auth / session / csrf header-ləri, 🔑 header-ləri), qrupun tokeni, `vars` və cavablar faylda olmur; import edənin öz 🔑 tokeni tətbiq olunur

## [2.5.31] — 2026-12-08
### Added
- F-011 Postman: **🧩 skriptlər və ▶ ardıcıl işlətmə** (R13) — API formasında "Sorğudan əvvəl" / "Cavabdan sonra" JavaScript (`vars`, `req`, `res`, `log`, `stop`, `await`); URL / header / body-də `{{ad}}` → `vars.ad`. Qrup başlığında ▶ API-ləri sırayla göndərir, xətada / `stop()`-da dayanır, ■ ilə dayandırılır; addımlar və `vars` qrupun altında görünür. Qrup içində API sırası sürükləmə ilə dəyişir (nömrələnir). Dəyişənlər qrupla IndexedDB-də saxlanılır; lokal olmayan saytda ▶ təsdiq soruşur

## [2.5.30] — 2026-12-07
### Added
- F-011 Postman: **qrupun öz tokeni** — qrup başlığında 🔑 → pəncərə (header + token) və iki düymə: **Yadda saxla** / **Tokeni sil**. Token varsa qrupdakı sorğular onu, yoxdursa ümumi 🔑 tokeni işlədir; ümumi 🔑 tokeni olan qruplara toxunmur. API qrupa keçəndə (pəncərə / sürükləmə) qrupun tokenini alır; IndexedDB-də qrupla birlikdə saxlanılır

## [2.5.29] — 2026-12-07
### Changed
- Toast-lar üst-üstə yazılmır: eyni anda bir neçəsi olanda **alt-alta** görünür (ən yenisi altda, ən çox 5), hər biri öz vaxtında yox olur

## [2.5.28] — 2026-12-07
### Changed
- ✈ Postman-a göndər: uğurlu olanda **yaşıl** toast ("✓ Postman-a əlavə olundu"), alınmayanda **qırmızı** ("Postman-a əlavə olunmadı — request tapılmadı"); əvvəl boz idi və xəta göstərilmirdi

## [2.5.27] — 2026-12-07
### Changed
- Postman qrupunu ✕ ilə silmək **təsdiq** soruşur (başlıqda "«Ad» və içindəki N API silinsin? Bəli / Xeyr"); Bəli → qrup **içindəki API-lərlə birlikdə** silinir (əvvəl API-lər Qrupsuz-a qayıdırdı)

## [2.5.26] — 2026-12-07
### Changed
- Postman toolbar (`justify-between`): **＋ Yeni qrup** solda; "● Aktiv" və Enable / Disable sağda

## [2.5.25] — 2026-12-07
### Changed
- F-011 Postman: **qrupdakı API-lər də IndexedDB-də daimi saxlanılır** (`settings` → `postmanGroupItems`: orijinal, redaktə, son cavab) — panel / brauzer bağlananda itmir; yalnız Qrupsuz API-lər panel bağlananda silinir

## [2.5.24] — 2026-12-07
### Added
- F-011 Postman qrupları: **sürükləmə** (⠿) — qrupu başqa qrupun üstünə / altına ataraq sırasını dəyişmək (IndexedDB-də saxlanılır); API-ni qrupa atmaq (qrupsuzdan və ya başqa qrupdan), Qrupsuz başlığına atıb qrupdan çıxarmaq. Atılacaq yer işıqlanır

## [2.5.23] — 2026-12-07
### Changed
- F-011 Postman: **qruplar IndexedDB-də daimi saxlanılır** (`settings` → `postmanGroups`) — panel / brauzer bağlananda itmir, yalnız ✕ ilə silinir. İçindəki API-lər əvvəlki kimi yaddaşdadır: panel bağlananda silinir, qrup boş qalır

## [2.5.22] — 2026-12-07
### Added
- F-011 Postman: **📁 qruplar** — Enable-ın yanında **＋ Yeni qrup**: ad + qrupu olmayan API-lərdən seçim → Tətbiq et (seçimsiz də qrup yaranır). Siyahıda əvvəlcə qruplar (açılıb-bağlanır), sonra "Qrupsuz"
- Qrup başlığında **＋** (ad dəyiş / API əlavə et) və **✕** (qrupu sil — API-lər Qrupsuz-a qayıdır); boş / təkrar ad → xəbərdarlıq. Qruplar yaddaşda, panel bağlananda silinir

## [2.5.21] — 2026-12-07
### Changed
- 🔑 **Mövcud Tokeni əldə et** düyməsi Postman toolbar-ından panelin başlığına — "API Lens" yazısı ilə sağdakı ikonların **tam ortasına** keçdi (hər tab-dan görünür)

## [2.5.20] — 2026-12-07
### Added
- Panel açılanda **Record avtomatik başlayır** (aktiv tab http/https-dirsə; qeyd artıq gedirsə və ya siyahı doludursa — pop out / dock, dayandırılmış qeyd — toxunulmur)

## [2.5.19] — 2026-12-07
### Changed
- Postman toolbar: Enable / Disable solda, 🔑 düyməsi sağ küncdə; düymənin adı "🔑 Mövcud Tokeni əldə et"

## [2.5.18] — 2026-12-07
### Added
- F-011 Postman: **🔑 Token** düyməsi (Enable / Disable-ın yanında) — aktiv tab-dakı saytın tokenini tapır: qeyd olunmuş sorğuların header-i (`Authorization`, `X-Access-Token`…), `localStorage`, `sessionStorage` (iç-içə JSON da), `IndexedDB`, cookie (`HttpOnly` da). Refresh və vaxtı bitmiş tokenlər götürülmür
- Token bütün Postman sorğularına, sonra əlavə olunanlara və "Orijinala qaytar"-a tətbiq olunur; IndexedDB-də (`settings`) daimi saxlanılır, ✕ ilə silinir
- Uğurlu → yaşıl toast, uğursuz → qırmızı toast və səbəb

## [2.5.17] — 2026-12-07
### Changed
- F-011 Postman: ✈ "Postman-a göndər" düyməsi Qeyd / Saxlanmışlar-da **həmişə** görünür; siyahı və redaktə Enable-dan asılı deyil
- **Enable ⇄ Disable** yalnız göndərməni (Send) idarə edir; Disable siyahını artıq silmir (yalnız panel bağlananda silinir)

## [2.5.16] — 2026-11-06
### Added
- F-011 **Postman** (4-cü tab): Qeyd / Saxlanmışlar-da ✈ ilə request-i bura göndərmək, method / URL / header / body-ni redaktə edib **Send** — sorğu aktiv tab-ın içindən (saytdakı login / cookie ilə) gedir; status, müddət və response görünür
- Tab-ın öz **Enable ⇄ Disable** düyməsi (State kimi); ✈ yalnız aktiv ikən görünür; siyahı yalnız yaddaşda — Disable / panel bağlananda silinir
- Redaktə yadda qalır, **Orijinala qaytar**; altında açılıb-bağlanan "İstifadə qaydası"

## [2.5.15] — 2026-11-06
### Added
- Hər 3 tab-da (Qeyd, Saxlanmışlar, State) açılan qutunun hündürlüyü əl ilə dəyişir: alt kənarı dartmaq (300px-dən çox da, min 60px), iki klik → yenidən 300px. Bölünmüş (geniş pəncərə) görünüşə aid deyil

## [2.5.14] — 2026-11-06
### Fixed
- Watch aktiv olan tab local olmayan sayta keçəndə skript orada da işə düşürdü (hər saniyə skan); indi skript host-u özü yoxlayır və local deyilsə heç nə etmir

## [2.5.13] — 2026-11-06
### Changed
- Unwatch düyməsi boz (Stop kimi); Watch Record rəngində qalır

## [2.5.12] — 2026-11-05
### Changed
- Watch / Unwatch düyməsi Record ilə eyni rəngdə (`oklch(0.27 0.11 263.35)`, hover `oklch(0.4 0.17 263.22)`), bir az tünd border ilə (`oklch(0.18 0.08 263.35)`)

## [2.5.11] — 2026-11-05
### Added
- "İstifadə qaydası" bələdçisinin altında kiçik **Nümunə** kodu (`useState` + `user?.$watch?.('user', user)`)

## [2.5.10] — 2026-11-05
### Changed
- State bələdçisi: başlıq **"Necə istifadə etməli?"** → **"İstifadə qaydası"**; "dəyişən" → "variable"

## [2.5.9] — 2026-11-05
### Added
- State tab-ında Watch düyməsinin altında açılıb-bağlanan **"Necə istifadə etməli?"** bələdçisi (default bağlı, aşağıya açılır): `$watch`, `data-watch`, `data-watch-value`, react-hook-form nümunələri və qeydlər

## [2.5.8] — 2026-11-05
### Changed
- State tab-ının düyməsi: **İzləməyə başla / İzləməni dayandır** → **Watch / Unwatch**

## [2.5.7] — 2026-11-05
### Changed
- 3-cü tab-ın adı yenidən **State** (İzləmə → State); funksionallıq dəyişmir

## [2.5.6] — 2026-11-05
### Changed
- 3-cü tab **State** → **İzləmə**
- İzləmə Record-dan tam ayrıldı: yalnız tab-ın öz düyməsi ilə açılır / bağlanır (Record lazım deyil, Stop onu söndürmür; lazım olanda debugger-i özü qoşur)
- Düymə solda, boz rəngdə və keçidlidir: **İzləməyə başla** ⇄ **İzləməni dayandır**; dayandıranda səhifədən hər şey (`$watch`, skan, skript) silinir
- Tab aktiv tab local olanda görünür (Record-dan asılı deyil); panel bağlananda izləmə də dayanır

## [2.5.5] — 2026-11-05
### Added
- `dəyər?.$watch?.('ad', dəyər)` — istənilən dəyərin öz metodu kimi (Aktivləşdir basılanda `Object.prototype`-a görünməz, üzərinə yazıla bilən metod əlavə olunur; `Object.keys` / `JSON` / `for…in` onu görmür)

## [2.5.4] — 2026-11-05
### Added
- `window.$watch?.('ad', dəyər)` — koddan istənilən dəyişəni (obyekt, massiv, primitiv; hook, funksiya, React-dən kənar) State tab-ında izləmək; yeni dəyər dərhal, yerində mutasiya (`obj.name = …`) ≤ 1 san ərzində görünür

## [2.5.3] — 2026-11-05
### Changed
- State watcher artıq Record ilə avtomatik başlamır — yalnız State tab-ındakı **Aktivləşdir** düyməsi ilə inject olunur (Record aktiv olmalıdır); Stop / yeni Record onu söndürür

## [2.5.2] — 2026-11-05
### Fixed
- Local yoxlaması genişləndi: bütün `127.x.x.x`, `*.localhost`, `[::1]`, `0.0.0.0` (əvvəl yalnız `localhost` / `127.0.0.1`); LAN IP-ləri local sayılmır

## [2.5.1] — 2026-11-05
### Fixed
- State tab yalnız local səhifədə (`localhost` / `127.0.0.1`) görünür və watcher yalnız orada inject olunur; digər saytlarda tab gizlidir (xəta verirdi)

## [2.5.0] — 2026-11-05
### Changed
- 3-cü tab **Redux** → **State** (F-010): `data-watch` prop-u olan React komponent / state / react-hook-form dəyərləri canlı göstərilir (state-watcher prototipinin məntiqi)
- Açıq səhifədə də dərhal işləyir — yeniləmək lazım deyil

### Removed
- F-009 Redux action izləməsi və scope-lar

## [2.4.19] — 2026-11-05
### Added
- F-009 Redux Action Tracker: 3-cü tab **Redux** — qeyd zamanı Redux action-ları (type, payload) və istifadəçinin əlavə etdiyi scope-ların state-i
- Scope-lar (məs. `taxpayerSlice`) yadda saxlanılır; Redux DevTools ilə birlikdə işləyir; yeni icazə yoxdur (CDP)

## [2.4.18] — 2026-11-05
### Changed
- Record düyməsinin hover rəngi: `oklch(0.4 0.17 263.22)`

## [2.4.17] — 2026-11-05
### Changed
- Record düyməsinin fonu: `oklch(0.27 0.11 263.35)` (tünd göy)

## [2.4.16] — 2026-11-05
### Changed
- "Start" düyməsi "Record" adlandırıldı və rəngi mavi oldu

## [2.4.15] — 2026-11-05
### Changed
- Saxlanmışlarda tək sətri 🗑 ilə silmək artıq təsdiq soruşmur; təsdiq yalnız "Hamısını sil"də qalır

## [2.4.14] — 2026-11-05
### Changed
- Start / Stop düyməsi Qeyd alt sətrinin ən soluna, "Təmizlə"nin yanına köçürüldü (siyahı boş olanda da görünür)

## [2.4.13] — 2026-11-05
### Changed
- "Təmizlə" düyməsi Qeyd siyahısının üstündəki (Müqayisə et olan) sətrin ən soluna köçürüldü

## [2.4.12] — 2026-11-05
### Added
- Qeyd hissəsində 🚫 "Təmizlə" düyməsi — yalnız Qeyd siyahısını silir (DevTools kimi); qeyd gedirsə davam edir, saxlanmışlar qalır

## [2.4.11] — 2026-11-04
### Removed
- Müqayisədə "Nəzərə alma" sahəsi (yeri boş saxlanılır)
### Changed
- Müqayisədə A / B blokunun üstünə və altına +4px məsafə

## [2.4.10] — 2026-11-04
### Removed
- "— Kiçilt / ▢ Böyüt" düyməsi (panelin ölçüsünü dəyişmirdi)

## [2.4.9] — 2026-11-04
### Changed
- Panel istənilən yolla bağlananda (Chrome-un öz "Close side panel" ✕-i, ikon, ayrı pəncərənin ✕-i) saxlanmamış Qeyd silinir və qeyd dayanır; ⧉ / ⇥ keçidində data qalır

## [2.4.8] — 2026-11-04
### Changed
- ✕ Bağla: qeyd dayanır və saxlanmamış "Qeyd" siyahısı silinir (Saxlanmışlar qalır)

## [2.4.7] — 2026-11-04
### Added
- Detallarda Payload və Response üçün kopyala düyməsi

## [2.4.6] — 2026-11-04
### Changed
- Yadda saxlama popup-unda placeholder: "məs. sifariş-uğurlu" → "API üçün ad yazın"

## [2.4.5] — 2026-11-04
### Added
- Saxlanmışlarda **Hamısını sil** (təsdiq ilə)

## [2.4.4] — 2026-11-04
### Added
- Qeyd tab-ında müqayisə: 2 request seç → ⇄ Müqayisə et (yalnız cari qeydin request-ləri)

## [2.4.3] — 2026-11-04
### Changed
- "Yadda saxla" düyməsi: emoji əvəzinə çərçivəli bookmark ikonu, hover-də mavi

## [2.4.2] — 2026-11-04
### Removed
- Saxlanmışlarda Export / Import və "Hamısını seç"

## [2.4.1] — 2026-11-04
### Added
- HAR export (F-002): Stop → ⬇ HAR, HAR 1.2, DevTools-a import olunur, həssas sahələr mask olunur

## [2.4.0] — 2026-11-04
### Added
- Layihə strukturu və sənədləşmə
- Extension skeleti: React + TypeScript + Vite + Tailwind, side panel, Start / Stop recorder (XHR / Fetch)
- Recorder: headers, payload, response body, IndexedDB
- Side panel: açılan request qutusu (JSON formasında)
- Ayrı pəncərə rejimi (⧉ / ⇥), yazılan tab-ın göstərilməsi
- Geniş pəncərədə DevTools kimi bölünmüş görünüş (siyahı | detallar)
- API yadda saxlama (F-003): 💾, Saxlanmışlar tab-ı, adını dəyiş, sil, JSON export / import (həssas sahələr export-da mask olunur)
- Sabit extension ID
- Saxlanmışlar tab-ında geniş pəncərədə bölünmüş görünüş
- Dark mode (default) və ☀️ / 🌙 keçid
- API müqayisəsi (F-004): key / dəyər / key + dəyər, JSON qarşı-qarşıya, siyahı hesabatı, ignore siyahısı, id-yə görə uyğunlaşdırma
- Müqayisədə path parametrləri keçilir: `objects/123` ↔ `objects/456` eyni API sayılır

### Fixed
- Bölünmüş görünüşdə yalnız ad kliklənirdi — indi bütün sətir kliklənir

### Changed
- Extension adı: QA Debugger → API Lens
