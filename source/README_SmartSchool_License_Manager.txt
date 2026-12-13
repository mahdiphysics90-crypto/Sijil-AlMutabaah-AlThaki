SmartSchool License Manager – Cloudflare Worker

ملف النشر الصحيح: worker-v3.js

Cloudflare Worker name: smartschool-license-manager
Worker URL: https://smartschool-license-manager.mahdiphysics90.workers.dev

Production Secrets المطلوبة (لا تغيّر أسماءها):
1) SS_LICENSE_ADMIN_TOKEN — كلمة مرور المسؤول القوية التي أنشأتها (32 حرفاً أو أكثر).
2) SS_RSA_PRIVATE_KEY — محتوى ملف smartschool-private.pem كاملاً بصيغة PKCS#8 PEM.

المستخدم: admin

المسارات: GET /health ، GET /public-key ، POST /admin/login ، POST /issue

الخطوات:
1. افتح Worker smartschool-license-manager في Cloudflare.
2. اختر Edit code.
3. استبدل محتوى المحرر كاملاً بمحتوى worker-v3.js.
4. تأكد أن Problems لا تعرض أخطاء TypeScript/JavaScript.
5. اضغط Deploy.
6. اختبر رابط /health ثم /public-key. يجب أن يعرض الأول ok:true والثاني publicKeyPem.

مهم: المفتاح العام داخل worker-v3.js وهو آمن للنشر. المفتاح الخاص وكلمة مرور المسؤول يبقيان فقط في Cloudflare Secrets. لا تضعهما في ملفات البرنامج ولا ترسلهما لأحد.

ملاحظة: /issue يصدر ترخيصاً دائماً أو سنوياً مربوطاً بمعرف جهاز DEV-XXXXXXXX-XXXXXXXX. لا يعني هذا أن عملية الدفع الإلكتروني قد تم ربطها؛ بوابة Qi Card تحتاج بيانات API رسمية وتكامل منفصل.
