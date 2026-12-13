# Много лосося — React + NestJS + PostgreSQL

Адаптивная витрина доставки еды в стилистике `mnogolososya.ru`: каталог, поиск, карточка блюда, схема модификаторов, адрес/самовывоз, устойчивая корзина, checkout, серверный пересчёт заказа и мобильная админка.

## Структура

- `app/` — React 19 / Next-compatible frontend на vinext;
- `server/` — NestJS REST API;
- PostgreSQL — категории, товары, акции, заказы, позиции и неизменяемые снимки выбранных модификаторов;
- `docker-compose.yml` — PostgreSQL 16 для обычного локального запуска.

## Быстрый запуск

### 1. База данных

Через Docker:

```bash
npm run db:docker
```

Если PostgreSQL уже установлен в Windows, можно запустить изолированную базу на порту `55432`:

```powershell
npm run db:local
```

### 2. NestJS API

```powershell
cd server
Copy-Item .env.example .env
npm install
npm run dev
```

При локальной базе без Docker замените `DATABASE_URL` в `server/.env` на:

```text
postgresql://losos@127.0.0.1:55432/losos
```

API будет доступен по адресу `http://localhost:4000/api`.

### 3. React frontend

В другом терминале:

```powershell
Copy-Item .env.example .env.local
npm install
npm run dev
```

Сайт откроется на `http://localhost:3000`.

## API

- `GET /api/health` — состояние сервера;
- `GET /api/regions` — доступные города;
- `GET /api/categories?region=bishkek` — категории вместе с товарами;
- `GET /api/products?search=лосось&category=rolly-2&region=bishkek` — поиск и фильтрация;
- `GET /api/products/:id` — карточка товара;
- `POST /api/auth/whatsapp/request` — одноразовая ссылка на WhatsApp-бота;
- `POST /api/auth/whatsapp/status` — защищённая проверка статуса подтверждения;
- `GET|POST /api/auth/whatsapp/webhook` — проверка и события Meta WhatsApp Cloud API;
- `POST /api/auth/request-code` и `POST /api/auth/verify-code` — резервное подтверждение по SMS;
- `GET /api/auth/profile` — текущие и завершённые заказы клиента;
- `POST /api/orders` — создание заказа;
- `GET /api/admin/dashboard?region=bishkek` — каталог и акции для админки;
- `GET /api/admin/analytics?region=bishkek&period=week` — агрегированная аналитика без выгрузки заказов в браузер;
- `GET /api/admin/orders?regionSlug=bishkek` — очередь заказов;
- `GET /api/admin/orders/:id` — полная карточка заказа;
- `PATCH /api/admin/orders/:id/status` — перевод заказа в следующий статус;
- `GET /api/admin/customers?region=bishkek` — клиентская база и история заказов.

Рабочие `/api/admin/*` требуют персональный Bearer-сеанс сотрудника и соответствующие права. Общий код используется только для создания первого владельца. Публичного метода чтения заказа с телефоном и адресом нет. Инструкции новой панели: [docs/admin-redesign.md](docs/admin-redesign.md).

Пример тела заказа:

```json
{
  "idempotencyKey": "checkout-unique-key",
  "regionSlug": "bishkek",
  "deliveryType": "delivery",
  "customerName": "Имя",
  "phone": "+996555123456",
  "address": "Бишкек, проспект Чуй, 123",
  "latitude": 42.8746,
  "longitude": 74.5698,
  "paymentMethod": "card",
  "utensilsCount": 1,
  "noUtensils": false,
  "items": [
    {
      "productId": 1,
      "quantity": 2,
      "modifiers": [
        { "groupId": "extra-sauce", "itemId": "sweet-chili", "quantity": 2 }
      ]
    }
  ]
}
```

Клиентская цена не считается доверенной: API заново проверяет регион, доступность, required/min/max, single/multiple, количество и доплаты по актуальному каталогу.

## Интеграция EDU POS

Сайт и мобильное приложение никогда не обращаются к EDU POS напрямую. Единственная точка интеграции — NestJS backend в `server/`, а `EDU_POS_API_KEY` хранится только в его переменных окружения.

```text
EDU_POS_URL=https://POS-DOMAIN/api/integration/v1
EDU_POS_API_KEY=edu_live_...
EDU_POS_TIMEOUT_MS=10000
EDU_POS_MENU_EXPORT_TIMEOUT_MS=60000
EDU_POS_MENU_EXPORT_PATH=/menu
```

После настройки backend:

- получает меню при запуске и каждые 5 минут;
- получает стоп-лист каждые 45 секунд;
- отправляет заказ с неизменяемым `externalOrderId` и POS-идентификаторами блюд;
- проверяет активные заказы каждые 7,5 секунды;
- повторяет временно неудавшуюся отправку через 5, 15, 30 и 60 секунд, сохраняя тот же `externalOrderId`;
- сохраняет POS-номер, статус, прогресс и причины отклонения позиций в PostgreSQL.

Сопоставление блюд хранится в `products.posDishId` и `products.posVariantId`. При синхронизации backend сначала использует эти поля, а для ещё не сопоставленных блюд пробует точное уникальное совпадение нормализованного названия. Идентификаторы можно указать вручную в редакторе блюда. В админке «↓ Из EDU POS» получает цены и стоп-лист, а «↑ В EDU POS» одним запросом отправляет категории, блюда, цены, доступность и модификаторы общего меню выбранного города. Если у поставщика другой путь импорта, он задаётся через `EDU_POS_MENU_EXPORT_PATH`.

Новый заказ сначала появляется в админке NAKTA Sushi. Нажатие администратором «Подтвердить заказ» отправляет его в EDU POS, но локальный статус меняется на «Подтверждён» только после успешного ответа кухни. При ошибке заказ остаётся новым, а повтор использует тот же `externalOrderId` и восстанавливает уже созданную POS-запись вместо дубля.

Административные методы (требуют Bearer-сеанс и разрешения интеграции):

- `GET /api/admin/edu-pos/status` — конфигурация и последние синхронизации без вывода ключа;
- `POST /api/admin/edu-pos/sync-menu` — ручная синхронизация меню;
- `POST /api/admin/edu-pos/sync-stop-list` — ручная синхронизация стоп-листа.
- `POST /api/admin/edu-pos/export-menu?region=bishkek` — экспорт полного общего меню города в EDU POS одним запросом.

Перед включением в production выполните миграции обычной командой `npm --prefix server run migration:run`, затем проверьте сопоставление всех продаваемых блюд в админке. Пока переменные EDU POS не заданы, интеграция остаётся выключенной и существующий локальный сценарий заказов продолжает работать.

## WhatsApp-авторизация

Основной способ подтверждения номера работает через официальный WhatsApp Cloud API. Пользователь вводит номер, сайт создаёт длинный одноразовый код и открывает чат с готовым сообщением. Webhook сверяет код и реальный номер отправителя, после чего сайт автоматически получает короткоживущий токен подтверждения. SMS через Nikita остаётся fallback.

Переменные backend:

```text
WHATSAPP_BOT_PHONE=996555123456
WHATSAPP_PHONE_NUMBER_ID=...
WHATSAPP_ACCESS_TOKEN=...
WHATSAPP_APP_SECRET=...
WHATSAPP_WEBHOOK_VERIFY_TOKEN=...
WHATSAPP_GRAPH_API_VERSION=v23.0
```

В Meta for Developers укажите callback:

```text
https://losos-production.up.railway.app/api/auth/whatsapp/webhook
```

Verify token должен совпадать с `WHATSAPP_WEBHOOK_VERIFY_TOKEN`; для WhatsApp Business Account нужно подписаться на поле `messages`. Секреты Meta должны храниться только в backend-переменных окружения.

## Каталог и миграции

При запуске API TypeORM применяет только версионированные миграции. Полный каталог добавляется идемпотентно: отсутствующие категории, блюда и акции создаются, а изменения администратора не перезаписываются.

Комплектация задаётся у каждого блюда во вкладке «Комплектация»: `kitItems` содержит идентификатор позиции из каталога комплектации и количество на одну порцию. Корзина и API умножают это количество на число блюд; блюда с пустым списком не добавляют соусы автоматически. Покупатель может уменьшить количество включённых позиций, а дополнительные соусы заказываются из топпингов. Для городов с общим меню используется каталог комплектации города-источника.

Перед запуском обновлённого API примените миграцию `1785009000000-AddProductKitItems` обычной командой `npm --prefix server run migration:run`. Она задаёт роллам и суши по одному соевому соусу, имбирю и васаби; остальные блюда получают пустую комплектацию. В заказе сохраняется исходный набор включённых позиций, поэтому дальнейшие изменения меню не меняют уже оформленный заказ.

После изменения `app/data/catalog.ts` обновите воспроизводимый серверный снимок:

```powershell
npm --prefix server run catalog:generate
```

Ручные команды для Railway или локальной диагностики:

```powershell
npm run build
npm run start
npm --prefix server run build
npm --prefix server run migration:run
npm --prefix server run seed
```

Frontend на Railway должен собираться и запускаться стандартным Node-runtime:

```text
Build Command: npm run build
Start Command: npm run start
```

Для карты достаточно задать в Variables frontend-сервиса `YANDEX_MAPS_API_KEY`.
Если используются отдельные ключи сервисов Яндекса, дополнительно задайте
`YANDEX_SUGGEST_API_KEY` и `YANDEX_GEOCODER_API_KEY`. После изменения Variables
нужно применить staged changes и дождаться нового deployment. Проверка настройки:
`GET /api/maps-config` должен возвращать непустые `mapsApiKey` и `suggestApiKey`,
а `GET /api/geocode?region=bishkek&q=Манаса%201` — статус `200`.

## Фотографии меню

Фото, загруженные в админке, сервер сохраняет файлами WEBP в таблицу `media_files` PostgreSQL и пишет в поле `image` https-ссылку вида `https://<API>/api/media/<hash>.webp`. Ключи и внешние хранилища не нужны: файлы попадают в те же резервные копии, что и база. Размер подгоняется под карточку: блюдо до 800 px по длинной стороне, обложка категории до 1200 px, баннер акции до 1600 px, модификаторы и комплектация до 400 px. Имя файла — хеш содержимого, поэтому ответ кешируется браузерами на год (`Cache-Control: immutable`), а одинаковые фото хранятся один раз. Ссылки на внешние изображения (например, Yandex Object Storage) остаются как есть.

Адрес API для ссылок берётся из `MEDIA_PUBLIC_BASE_URL`, а если она не задана — из `RAILWAY_PUBLIC_DOMAIN`, которую Railway выставляет сам. Если API переедет на другой домен, задайте `MEDIA_PUBLIC_BASE_URL=https://новый-домен` до загрузки новых фото.

Старые фото, сохранённые в базе как `data:image/...;base64`, переносит отдельный скрипт. По умолчанию он только проверяет и считает, ничего не меняя; с `--apply` сохраняет файлы и заменяет значения ссылками. Повторный запуск безопасен: он трогает только оставшиеся `data:`-значения, а строку, которую в это время изменили в админке, пропускает до следующего запуска.

```powershell
npm --prefix server run media:migrate
npm --prefix server run media:migrate -- --apply
```

На Railway удобнее запускать его внутри сервиса API (`railway ssh`), где уже есть `DATABASE_URL` и `RAILWAY_PUBLIC_DOMAIN`: `node dist/migrate-inline-images.js`, затем то же с `--apply`. Перед этим должна быть применена миграция `1785016000000-AddMediaFiles` (она выполняется при обычном деплое).

## Проверка сборки

```powershell
npm run build
npm run vercel-build
npm run lint
npm test
npm run api:build
npm --prefix server test
```

`npm run build` и `npm run vercel-build` проверяют Next.js production-путь,
который используется frontend-сервисом на Railway.

## Отправители SMS

Сайт NAKTA и мобильное приложение используют общий backend, который отправляет новые коды только от `NktaSushiKG`. Backend Daana Sushi отправляет только от `DaanaSushKG`. Отправитель зафиксирован в серверном коде и не принимается от клиента.

Для разделения брендов используется [SMS XML API Nikita](https://smspro.nikita.kg/kg/documents/smspro.nikita.kg-XML-api.pdf): в каждом запросе явно передаётся `sender`. Общий OTP-ключ не позволяет документированным способом выбирать отправителя; менять одно общее имя в кабинете между запросами нельзя.

Перед публикацией новой версии backend добавьте в окружение каждого проекта логин и пароль **API того же аккаунта Nikita**:

```env
NIKITA_SMS_LOGIN=ваш-логин-API
NIKITA_SMS_PASSWORD=ваш-пароль-API
```

Оставьте существующие `OTP_HASH_SECRET` в NAKTA, `JWT_SECRET` в Daana и `NIKITA_OTP_API_KEY` для завершения проверки старых кодов. Новые коды состоят из шести цифр, действуют пять минут и хранятся на сервере только в виде HMAC. Сохраняются лимиты отправки и пяти попыток ввода. Если SMS-доступ не настроен или провайдер отклоняет запрос, сервер возвращает ошибку без переключения на общее имя OTP. До добавления переменных новый backend публиковать нельзя. Пересборка мобильного приложения для этой серверной настройки не нужна.
