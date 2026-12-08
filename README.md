# 余音合唱班·长句换气交错

余音合唱班的指挥准备一段四声部长乐句。各声部长把每人的换气拍位和时长登记下来，伴奏员对照最少发声人数标出排练需要重来的一小段。

## 业务模块

1. 长句排练总览
2. 换气拍位登记
3. 声部覆盖复核
4. 合排提示签发
5. 演算对照

核心数据包括 发声声部、团员换气区间、覆盖不足窗口。

## 浏览器计算

乐句拍位按节拍速度折算到秒，换气时长以秒计。每人的模拟换气占用半开时间区间；把相同时间戳的变动一并计算，按声部找出低于最少发声人数的连续窗口。

预置方案和演示资料由 `src/domain/` 提供。记录、演算快照和交接凭证存入当前站点的浏览器存储。每次演算保存输入名称、参数和结果，已有签发记录可随结果导出 JSON。首次打开时装载样例，刷新时保留浏览器状态。

## 使用方式

```sh
docker compose up -d --build --wait
```

访问 http://localhost:18877。可在命令前添加 `FRONTEND_PORT=其他端口`。容器运行生产版静态页面，NGINX 对前端路由做回落。结束使用后执行 `docker compose down`。

本地开发使用 Node.js 22.23.4。执行 `npm ci` 和 `npm run dev`，生产构建执行 `npm run build`。

| 演示身份 | 录入记录 | 运行演算 | 签发 | 导出签发凭证 |
|---|---|---|---|---|
| 录入员 | 是 | 是 | 否 | 是 |
| 复核员 | 否 | 是 | 是 | 是 |
| 访客 | 否 | 否 | 否 | 否 |

这些身份用于离线演示流程和页面权限。同一浏览器站点上的人可通过页面切换身份，生产部署需要另行引入身份验证才能强制实施访问控制。

## 业务演练

1. 先核对四个声部本次到场团员的名字。
2. 在长句标记上录入每人的换气拍位和时间。
3. 运行常速错开档，检查各声部最低发声人数。
4. 切换加速合排档，复听时间表里同时发生换气的段落。
5. 用双人保底档核对声部配置能否满足领唱需要。
6. 签发附缺口时间段的提示给负责打拍的伴奏员。

## 演算对照的缺口对应规则

缺口没有延续标记，对照页不依赖各次演算内部的缺口编号，而是按下述稳定规则对应（实现见 `src/core/compare.ts`）：

1. 先按声部分组，跨声部缺口永不对应；团员调组后，旧声部与新声部的缺口分别独立判读。
2. 同一声部内按起点排序，逐段选择与旧缺口时间重叠（半开区间）且起点最早的新缺口，一对一占用：缩短或平移只产生一条提醒，不会拆成两条重复记录。
3. 时间不重叠的旧缺口记为「旧缺口消失」；没有旧缺口对应的新缺口记为「新增缺口」，旧缺口消失后另起的一段不会并进旧记录。
4. 匹配上的两段再按时长与起点区分为持续不变、缩短、变长、平移；节拍速度或最少人数不一致时页面先提示参数差异。
5. 调组团员按不变的团员编号识别（如编号 `zt01` 的周棠由女高音调入女低音），并在换气存档中标注。
6. 每份演算快照保存当时使用的换气拍位、时长与结构化缺口窗口，重新演算不改写历史；缺少结构化字段的旧快照从当时的逐项发现文本还原窗口，无法还原的拍位明确标注「待复核」，不臆造数据。

## 技术栈

Vue 3.5.47, Vue Router 5.6.1, Pinia 4.1.0, Element Plus 2.14.9, Vite 8.4.1, TypeScript 6.0.3, Node.js 22.23.4, Web Storage, NGINX, Docker Compose

## 目录结构

```text
src/                         浏览器端应用
  main.ts                    挂载 Vue、Pinia、路由和 Element Plus 组件
  Shell.vue                  全局导航与演示身份切换
  router.ts                  五个业务页面的路由与默认跳转
  store.ts                   Pinia 工作区状态与更新订阅
  library.ts                 Element Plus 按钮与状态标签封装
  library-components.d.ts    全局组件的模板类型声明
  domain/                    本项目的业务数据和计算
    records.ts               「换气拍位登记」的录入字段与初始样例
    controls.ts              「声部覆盖复核」的参数与对比方案
    analysis.ts              将换气占用叠成时间区间并检查每一声部同时发声人数
    seedRuns.ts              上周/本周两份历史演算的冻结输入（含调组团员与跨周缺口）
  pages/                     路由页面
    Overview.vue             「长句排练总览」的示例图与当前进度
    Records.vue              「换气拍位登记」的维护、检索和分组筛选
    Workbench.vue            「声部覆盖复核」的参数调整、选样与复核结果
    Handoff.vue              「合排提示签发」的历史、签发与凭证下载
    Compare.vue              「演算对照」按声部与时间区间稳定对应缺口，并保留各次换气拍位存档
  components/                跨页面的界面组件
    FieldInput.vue           按字段类型显示数值、文本或选项输入
    MetricsStrip.vue         显示关键指标及读数口径
    PlotPanel.vue            把计算结果绘制成条形图或几何图
    RecordEditor.vue         编辑记录与确认删除
    RecordTable.vue          显示业务明细并进入编辑
    ResultPanel.vue          组织计算结论、指标、图表与逐项发现
    ScenarioPicker.vue       切换业务预设
    SectionHead.vue          统一页面标题与操作区
  core/                      共享数据模型与本地工作流
    types.ts                 录入记录、计算结果、快照和身份类型
    workspace.ts             项目信息、路由路径、角色权限与数字显示
    state.ts                 协调记录更新、演算与交接签发
    storage.ts               站点隔离存储、首次样例装载与读写保护
    compare.ts               缺口对应规则（区间重叠一对一匹配）、调组识别与历史数据兼容
    validation.ts            字段范围、选项和输入转换规则
    records.ts               记录查找、分组与选样
    exports.ts               创建和下载交接 JSON
scripts/
  compare.test.mjs           对照规则与历史演算的断言测试（node --test）
  styles/                    界面样式
    base.css                 配色、字体、表单元素与通用样式
    layout.css               导航、页面栅格和响应式布局
    results.css              指标、分析图和复核结果的样式
brief.json                   场景信息、页面标题、主题色与演示流程
index.html                   Vite 应用入口文档
package.json                 运行脚本与锁定的直接依赖
package-lock.json            npm ci 使用的完整依赖锁
vite.config.ts               Vue 插件及生产构建配置
tsconfig.json                TypeScript 和 Vue 模板类型检查配置
Dockerfile                   Node.js 构建与 NGINX 静态发布
compose.yaml                 前端服务、监听端口与健康检查
nginx.conf                   静态资源缓存、健康检查和前端路由回落
.env.example                 前端端口 FRONTEND_PORT 的配置样例
.dockerignore                排除依赖、日志和本地构建目录
.gitignore                   排除本地开发产物与环境文件
```
