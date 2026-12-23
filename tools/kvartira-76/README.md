# Квартира 79,0 м²: исходники 3D-модели

Из этих файлов собирается страница `docs/kvartira-76/`. Модель строится в Blender, свет просчитывается заранее в Cycles, браузер показывает готовый результат.

## Что где лежит

- `fl/flat.py` — стены, окна, двери, список комнат и порядок сборки.
- `fl/rooms.py` — мебель и предметы по комнатам. Чаще всего правки нужны здесь.
- `fl/mats.py` — материалы и цвета трёх стилей (`jp`, `sc`, `md`).
- `fl/geo.py`, `soft.py`, `catgen.py`, `phconv.py` — детали, подушки и ткань, кошка, подготовка скачанных моделей.
- `fl/tex.py`, `envs.py`, `sky.py` — текстуры, небо для расчёта света, вид за окном.
- `fl/scene.py` — кадры Cycles, `fl/bake.py` — расчёт света, `fl/lmenc.py` — очистка и сжатие, `fl/export.py` — геометрия и карта проходов.
- `npm/src/` — просмотрщик (three.js) и сама страница, `npm/build.mjs` — сборка.
- `npm/ui-test.cjs`, `paths.cjs`, `nogl.cjs`, `shot.cjs` — проверки управления, маршрутов, работы без WebGL и снимки экрана.

Координаты в метрах: x вправо по плану, z вниз по плану, y вверх.

## Как пересобрать

Нужны Python 3.13 с пакетами `bpy numpy pillow scipy oidn tbb` в папке `bv/` рядом с `fl/` и Node.js 22 (`npm install` в папке `npm/`).

1. Скачать материалы Poly Haven (CC0): модели glTF в `ph/m/<имя>/`, текстуры 2K в `ph/t2/<имя>_d|n|r|h.jpg`, панорамы `homecoming_center_rooftop` и `sunset_jhbcentral` в `ph/hd/` и `ph/hd4/`.
2. `phconv.py` с именами моделей (список ниже), затем `soft.py`, `catgen.py`, `tex.py`, `envs.py`, `sky.py`.
3. `bake.py prep`, `export.py`, `bakeall.sh`. Расчёт света занимает больше часа на четырёх ядрах.
4. `lmenc.py <стиль> <day|eve>` для всех шести вариантов.
5. Кадры для страницы: `stills.sh`, затем `post.py`.
6. `node build.mjs ../site m20 <номер сборки>`.

После `bake.py prep` весь свет нужно считать заново. При каждой публикации меняйте номер сборки, а если изменились файлы модели, то и имя папки (`m20`): иначе у посетителей останется старая версия из кэша.

## Модели Poly Haven

Число после двоеточия — доля оставленных треугольников.

`modern_arm_chair_01 outdoor_table_chair_set_01 potted_plant_02:0.6 potted_plant_01:0.2 pachira_aquatica_01:0.45 potted_plant_04 calathea_orbifolia_01 anthurium_botany_01:0.5 fern_02 ceramic_vase_01:0.25 ceramic_vase_02:0.25 ceramic_vase_04:0.3 wooden_bowl_01:0.3 wooden_bowl_02 wicker_basket_01:0.3 wicker_basket_02:0.35 Ukulele_01:0.6 rubber_duck_toy:0.6 football carved_wooden_elephant lemon:0.4 food_apple_01:0.25 food_pears_asian_01:0.4 croissant wooden_cutting_board tea_set_01:0.4 wall_clock alarm_clock_01:0.5 planter_box_01 planter_pot_clay brass_vase_02:0.6 mid_century_lounge_chair stationery_supplies watering_can_metal_01:0.4 wooden_spoon:0.3 book_encyclopedia_set_01:0.1 jug_01:0.4 dry_branches_medium_01:0.3 pot_enamel_01:0.4`
