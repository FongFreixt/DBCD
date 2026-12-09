# 写实数牌素材

川麻对局只使用万、筒、条三门，每门一至九，共 27 张。`blank-imagegen.png` 是 imagegen 生成的无字写实牌体。`scripts/build-realistic-tiles.ps1` 将项目原有数牌的准确字形和图案移至同一牌体，输出到 `src/static/tiles-v2/`。旧素材保留在 `src/static/tiles/`，牌背继续使用旧图。

这样处理是因为图生图试作把“萬”字画错；对局牌面必须可准确识别。筒牌的圆点和条牌的竹节由原图固定，避免生成时增减数量。一条沿用常见的鸟图案。

参考：[The Mahjong Line 的牌种说明](https://themahjongline.com/blogs/mahjong-tales/mahjong)、[一条鸟图案的设计变化](https://themahjongline.com/blogs/mahjong-tales/mahjong-tile-set-design-tony-watson)。不同牌具的纹饰会有变化，这里采用适合本项目的一套统一风格。

生成工具：内置 `image_gen`。最终牌体提示词：

> Use case: product-mockup. Generate one completely BLANK classic Chinese Mahjong tile, front-facing straight-on product photograph, warm ivory ceramic face, subtle green side edge, soft natural studio lighting, transparent background, no numbers, no characters, no circles, no bamboo, no bird, no logo, no text, no hands, no table, centered single tile with accurate rectangular proportions and rounded corners. The flat face must be empty for later placement of exact Mahjong symbols.

重建：在项目根目录执行 `powershell -ExecutionPolicy Bypass -File scripts/build-realistic-tiles.ps1`。
