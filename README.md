# WeekTrace · 零售经营周报

**销售额涨了 11.7%，为什么净额反而跌了 29.4%？** 从一张周报下钻到商品和发票，分清冲销、上周的大额订单与真正需要跟进的经营问题。

[打开交互看板](https://cocoi-say.github.io/WeekTrace/) · [阅读案例与复核 SQL](ANALYSIS.md) · [查看指标计算](weekly.sql)

[![WeekTrace 零售周报，默认显示 2011 年 1 月 17 日当周](preview.png)](https://cocoi-say.github.io/WeekTrace/)

## 三个值得看的周一

| 周一 | 看什么 | 核查动作 |
| --- | --- | --- |
| 2011-01-17 | 商品 23166 销售与取消各 £77,183.60，净额变化为零 | 追查净额下降最多的两个商品，定位上周大单 |
| 2011-06-06 | 原始净额比商品净额低 £34,311.56 | 检查被商品编码规则排除的手工冲销 |
| 2010-12-27 | 全周无记录 | 保留空值，暂停下一周环比，核对营业日历 |

选择所有市场、英国或英国以外，点击曲线切换周次。导出按钮提供所选市场的 52 周 CSV，采用 UTF-8 BOM，便于 Excel 打开。回购买家占比只使用有 ID 的购买者，旁边同时显示无 ID 的销售行占比。

## 本地复现

只看成品时，下载仓库后直接打开 `docs/index.html`。无需服务器、登录或外部脚本。

从原始数据重建需要 Python 3.10+ 和 SQLite 3.25+。在仓库根目录运行以下命令。

```bash
python -m pip install -r requirements.txt
python build.py
python -m unittest -v
```

首次运行从 UCI 下载约 23 MB 的压缩包，校验 SHA-256，流式读取 541,909 行并建立本地 SQLite 缓存。若下载失败，可将[原始压缩包](https://archive.ics.uci.edu/static/public/352/online+retail.zip)保存到 `data/retail.zip`。更改清洗规则后先运行 `python ingest.py` 重建缓存，再运行 `python build.py`。测试使用内存样例和已提交的汇总快照，可离线执行。

| 文件 | 职责 |
| --- | --- |
| [ingest.py](ingest.py) | 校验输入、识别冲销、逐行换算整数便士 |
| [weekly.sql](weekly.sql) | 建立周历、关联首次购买周、按市场计算环比及商品贡献 |
| [build.py](build.py) | 对账后写入静态汇总，不导出发票号和客户 ID |
| [docs/app.js](docs/app.js) | 本地筛选、周报提示、趋势图和 CSV 导出 |
| [test_weektrace.py](test_weektrace.py) | 核对时间边界、去重粒度、缺失周、商品退出和跨市场汇总 |

## 来源与许可

D. Chen (2015). [Online Retail](https://doi.org/10.24432/C5BW33). UCI Machine Learning Repository. 原始数据及本项目经清洗、分组与计算的衍生数据按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 提供。样本来自英国一家线上零售商，覆盖 2010-12-01 至 2011-12-09，含批发业务。结论限于历史样本。

代码采用 [MIT](LICENSE) 许可。项目开发使用了 OpenAI Codex 辅助编程与测试。
