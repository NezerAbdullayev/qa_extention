# Layihə qaydaları (Claude üçün)

## Git — bütün proseslər git ilə izlənir
- Hər məntiqi iş (sənəd yeniləməsi, feature, fix) ayrıca commit olur.
- Müəllif: **NezerAbdullayev <n1e2z3e4r5@gmail.com>** (lokal `git config`, `--global` yox).
- Commit və PR-larda **Claude adı / `Co-Authored-By` sətri / "Generated with Claude Code" YAZILMIR** — hamısı yalnız müəllifin adından gedir.
- **Hər dəyişiklikdən sonra avtomatik commit + push** edilir (`origin develop`) — istifadəçinin ayrıca "commit et" deməsini gözləmədən.
- **Branch:** iş `develop`-da aparılır. `main`-ə birbaşa commit / push edilmir — `develop` → `main` birləşdirilməsi yalnız istifadəçi deyəndə.
- Bir cavabda bir neçə müstəqil qərar/dəyişiklik varsa → hər biri ayrıca commit, sonra bir push.
- Remote: https://github.com/NezerAbdullayev/qa_extention

## Commit mesajı formatı — HƏMİŞƏ

> Tam qaydalar (scope siyahısı, bölmə, yoxlama siyahısı): [COMMIT_CONVENTION.md](COMMIT_CONVENTION.md)

```
<type>(<scope>): <4-7 sözlük ingiliscə açıqlama>
```

- `scope` opsionaldır (məs. `recorder`, `har`, `business`, `qa`).
- Açıqlama: **ingiliscə**, **4–7 söz**, kiçik hərflə başlayır, sonunda nöqtə yoxdur, əmr formasında (`add`, `fix`, `update` — `added` yox).

### Növlər (Conventional Commits)
| Type | Nə vaxt |
|---|---|
| `feat` | Yeni funksionallıq |
| `fix` | Bug düzəlişi |
| `docs` | Yalnız sənəd dəyişikliyi |
| `refactor` | Davranışı dəyişməyən kod dəyişikliyi |
| `style` | Format, boşluq (məntiq dəyişmir) |
| `test` | Test əlavə / dəyişiklik |
| `chore` | Konfiqurasiya, alətlər, struktur |
| `perf` | Performans yaxşılaşdırması |
| `build` / `ci` | Build sistemi / CI |

### Nümunələr
```
docs(business): define three primary user groups
feat(recorder): add start and stop buttons
fix(har): handle empty response bodies correctly
chore: initialize project structure and documentation
```

### Səhv nümunələr
```
docs: users yeniləndi                 ← azərbaycanca
feat: add button                      ← 4 sözdən az
fix: fixed the bug that was causing the har export to fail  ← 7 sözdən çox, keçmiş zaman
```

## Commit-dən əvvəl
1. `git status` və `git diff` ilə dəyişikliklərə bax.
2. Lazım olsa `docs/04-progress/PROGRESS.md` və `CHANGELOG.md`-ni yenilə.
3. Bir commit = bir məntiqi dəyişiklik. Fərqli işləri ayrı commit-lərə böl.

## Versiya — dəyişikliyin ölçüsünə görə (+0.0.1 / +0.1 / +1)
- Versiya `extension/public/manifest.json`, `extension/package.json` və `extension/package-lock.json`-da **eyni** saxlanılır (`chrome://extensions`-da görünən budur).
- Başlanğıc: **2.4.0** (2026-11-04). **2.5.0** (2026-11-05) — F-010 State Watcher. 2.5.33-ə qədər hər dəyişiklik son rəqəmi +1 artırırdı.
- Extension-a toxunan hər dəyişiklik commit-i (`feat`, `fix`, `perf`, `refactor`, `style`, `build`) versiyanı artırır. Versiya `MAJOR.MINOR.PATCH` (məs. `2.5.33`) — artım **dəyişikliyin ölçüsünə görə** seçilir (2026-12-08-dən):

| Dəyişiklik | Artım | Nümunə | Nə vaxt |
|---|---|---|---|
| **Çox kiçik** | son rəqəm **+1** ("+0.0.1") | `2.5.33 → 2.5.34` | bug fix, mətn / izah dəyişikliyi, rəng / yer / ölçü, kiçik UX düzəlişi, refactor |
| **Orta** | orta rəqəm **+1** ("+0.1"), son rəqəm **0** | `2.5.33 → 2.6.0` | yeni funksiya / düymə / bölmə, mövcud axının nəzərəçarpan dəyişməsi (məs. skriptlər, export / import, qruplar) |
| **Köklü** | birinci rəqəm **+1** ("+1"), qalanlar **0** | `2.5.33 → 3.0.0` | arxitektura / məlumat formatı dəyişir, köhnə saxlanmış məlumat və ya fayllar uyğun gəlmir, UI tam yenidən qurulur |

- Şübhə olanda kiçik pillə seçilir; orta / köklü artım commit-dən əvvəl cavabda qeyd olunur.
- Bir commit-də bir neçə dəyişiklik varsa — **ən böyüyünə** görə artırılır (bir dəfə).
- Versiya artımı həmin dəyişikliyin öz commit-inə daxil edilir (ayrıca commit yox).
- Yalnız sənəd (`docs`) və ya test commit-ləri versiyanı dəyişmir.
- `CHANGELOG.md`-də bölmə başlığı versiya ilə yazılır: `## [2.4.1] — YYYY-MM-DD`.
