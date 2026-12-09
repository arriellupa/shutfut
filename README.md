# shutfut.com | שותפות רשומה, אליעז דנוס משרד עורכי דין

אתר בעברית על חובת רישום שותפויות: מהי שותפות רשומה, החוק, ההנחיות של רשות התאגידים (ארכה עד 31.3.2027), עדכון מע״מ והשירות של המשרד. הודעות מהטופס נשלחות למייל kabala@lipka.co.il ונשמרות במסד נתונים, וממשק ניהול קצר מציג את כולן.

| | |
|---|---|
| **עמודים** | `/` האתר · `/privacy/` מדיניות פרטיות · `/admin/` ממשק ניהול |
| **אחסון** | Cloudflare Workers + Static Assets, מסד D1 (נוצר אוטומטית) |
| **מייל** | Resend, עם אותו מפתח ואותה כתובת שולח כמו באתרים mypinuibinui ו-ragua2 |
| **תלויות** | אין framework ואין תלויות בזמן ריצה. Wrangler לפיתוח ולפריסה בלבד |

## מבנה

```
public/                 כל מה שהגולש רואה
  index.html            האתר
  privacy/              מדיניות פרטיות
  admin/index.html      ממשק הניהול (סיסמה)
  assets/css/site.css   העיצוב
  assets/js/site.js     ספירת הימים עד 31.3.2027, ציר הזמן, הטופס, מקור הקמפיין והמרות Google Ads
  assets/img/           הלוגו והסמל
src/worker.js           השרת: קבלת פניות, שליחת מייל, ממשק הניהול
wrangler.jsonc          הגדרות Cloudflare: דומיין, כתובת המייל לפניות, מסד הנתונים
tools/preview.py        אריזת דף לקובץ אחד לתצוגה מקדימה (לא חלק מהאתר החי)
```

## העלאה לאוויר

שני הדומיינים רשומים בחשבון Cloudflare ומוגדרים ב-`wrangler.jsonc`. הכתובת הראשית היא shutfut.com; www.shutfut.com, shotfut.com ו-www.shotfut.com מופנים אליה ב-301, עם אותו נתיב.

1. **GitHub.** מאגר ריק בשם `shutfut`, ודחיפה של התיקייה אליו.
2. **Cloudflare.** Workers & Pages → Create → Import a repository → `shutfut`.
   - Project name: `shutfut` (חייב להתאים ל-`name` ב-`wrangler.jsonc`)
   - Build command: ריק. Deploy command: `npx wrangler deploy`
   - בפריסה הראשונה: מסד D1 בשם `shutfut` נוצר לבד, וארבע הכתובות מתחברות עם תעודת SSL.
3. **סודות.** Worker `shutfut` → Settings → Variables and Secrets → Add, מסוג Secret:
   - `ADMIN_PASSWORD` - סיסמת ממשק הניהול. הכניסה אפשרית רק עם הדוא״ל ari@lipka.co.il (`wrangler.jsonc` → `ADMIN_USER`)
   - `RESEND_API_KEY` - אותו מפתח Resend של mypinuibinui
4. **בדיקה.** לפתוח את https://shutfut.com, לשלוח הודעה, לוודא שהגיע מייל ל-kabala@lipka.co.il, ולהיכנס ל-https://shutfut.com/admin.

## גוגל

הכול מנוהל מממשק הניהול, בלשונית **שיווק בגוגל**, בלי לשנות קוד:

- **מזהי Google Ads, Analytics, Tag Manager וקוד אימות של Search Console** נשמרים שם ונכנסים לכל דפי האתר תוך דקה.
- **המרות:** שליחת טופס נשלחת כהמרה עם תווית הטופס; לחיצה על חיוג או מייל עם תווית החיוג (אם הוגדרה). ב-Analytics: `generate_lead` ו-`contact_click`. ב-Tag Manager: אירועי dataLayer `lead_submitted` ו-`contact_click`.
- **מקור כל פנייה:** `utm_*` ו-`gclid` נשמרים עם הפנייה. בממשק יש סינון "מ-Google Ads" וטבלת פניות לפי קמפיין.
- **כתובת יעד למודעות** מוכנה להעתקה.
- **לקידום אורגני:** `robots.txt` ו-`sitemap.xml` נוצרים לפי הדומיין, קישור קנוני, נתונים מובנים (LegalService, FAQPage), מילת המפתח בכותרת הראשית.

## שינויים נפוצים

| מה | איפה |
|---|---|
| כתובת המייל לפניות | `wrangler.jsonc` → `LEAD_TO` (אפשר כמה כתובות מופרדות בפסיק) |
| טקסטים | `public/index.html` |
| טלפון ומייל | חיפוש של `6917878` ו-`kabala@lipka.co.il` |
| המועד האחרון | `DEADLINE` ב-`public/assets/js/site.js`, והתאריך 31.3.2027 בטקסטים |
| נושאי הפנייה בטופס | `#f-topic` ב-`public/index.html` ו-`TOPICS` ב-`src/worker.js` (חייבים להתאים) |

## פיתוח מקומי

```bash
npm install
cp .dev.vars.example .dev.vars
npm run dev          # http://localhost:8787 ,ממשק ניהול ב-/admin (דוא״ל ari@lipka.co.il)
```

## ממשק הניהול

כניסה רק עם הדוא״ל ari@lipka.co.il וסיסמה (עם כפתור עין להצגת הסיסמה), ל-12 שעות. אחרי 8 ניסיונות שגויים הכניסה ננעלת לרבע שעה.

- **פניות:** רשימת כל הפניות מהחדשה לישנה, עם חיפוש, סינון (חדשות, טופלו, מ-Google Ads), סימון "טופלה", הערה פנימית, מחיקה, ייצוא לאקסל ובדיקת שליחת מייל.
- **שיווק בגוגל:** פניות לפי מקור וקמפיין, כתובות יעד למודעות, חיבור לכלים של גוגל, וצעדים להתחלת קמפיין.
