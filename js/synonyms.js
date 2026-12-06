/* 研究方向同义词词典（可选增强，不是必需）
 *
 * 作用：把同一概念的不同说法归到一个维度，提升召回与排序质量。
 *   例如用户搜「盐碱」，也能命中写「耐盐」「salt stress」的导师。
 *
 * 重要：这只是"增强层"。没有收录的词会走 match.js 里的原文兜底匹配，
 *   所以换到计算机、医学、经济学等任何领域，工具照样能用，不必改这个文件。
 *   若想为某个领域加词表，在数组末尾按同样格式追加一组即可，前端会自动读取。
 *
 * 字段说明：
 *   id      唯一标识
 *   label   展示名（会出现在结果卡片的方向标签上）
 *   core    核心词，命中时加权更高
 *   aliases 其余同义说法（中英文、缩写、基因名均可）
 */
window.SYNONYMS = [
  {
    id: 'salt', label: '耐盐 / 盐胁迫',
    core: ['耐盐', '盐胁迫', '耐盐碱', '盐碱'],
    aliases: ['耐盐', '盐胁迫', '耐盐碱', '盐碱', '盐害', '盐浓度', '盐酸感', '盐离子',
              'NaCl', 'salt tolerance', 'salt stress', 'saline', 'sodic']
  },
  {
    id: 'drought', label: '抗旱 / 水分胁迫',
    core: ['抗旱', '干旱'],
    aliases: ['抗旱', '干旱', '水分胁迫', '缺水', 'drought', 'water deficit', 'dehydration']
  },
  {
    id: 'cold', label: '耐冷 / 低温',
    core: ['耐冷', '低温'],
    aliases: ['耐冷', '低温', '冷害', '冷胁迫', 'chilling', 'cold tolerance', 'cold stress']
  },
  {
    id: 'heat', label: '耐热 / 高温',
    core: ['耐热', '高温'],
    aliases: ['耐热', '高温', '热害', '热胁迫', 'heat tolerance', 'heat stress']
  },
  {
    id: 'submerge', label: '耐涝 / 淹水',
    core: ['耐涝', '淹水'],
    aliases: ['耐涝', '淹水', '渍害', '涝害', 'submergence', 'waterlogging', 'flooding']
  },
  {
    id: 'germ', label: '种子萌发 / 活力',
    core: ['萌发', '发芽'],
    aliases: ['萌发', '发芽', '种子活力', '休眠', '穗发芽', 'germination', 'seed vigor', 'dormancy']
  },
  {
    id: 'gwas', label: 'GWAS / 关联分析',
    core: ['GWAS', '关联分析'],
    aliases: ['GWAS', '关联分析', '全基因组关联', '关联作图', 'association mapping',
              'association study', 'genome-wide association']
  },
  {
    id: 'qtl', label: 'QTL / 图位克隆',
    core: ['QTL', '图位克隆'],
    aliases: ['QTL', '基因定位', '图位克隆', '连锁分析', '遗传作图', 'map-based cloning',
              'linkage mapping', 'fine mapping']
  },
  {
    id: 'edit', label: '基因编辑 / CRISPR',
    core: ['基因编辑', 'CRISPR'],
    aliases: ['基因编辑', 'CRISPR', 'Cas9', 'Cas12', '碱基编辑', '引导编辑', '敲除', '编辑',
              'genome editing', 'base editing']
  },
  {
    id: 'transgenic', label: '遗传转化 / 转基因',
    core: ['遗传转化', '转基因'],
    aliases: ['遗传转化', '转基因', '转化体系', '农杆菌', 'transformation', 'transgenic']
  },
  {
    id: 'rna', label: '转录组 / RNA-seq',
    core: ['转录组'],
    aliases: ['转录组', 'RNA-seq', 'RNA测序', '表达谱', '差异表达', '转录组学',
              'transcriptome', 'transcriptomic', 'RNA sequencing', 'DEG']
  },
  {
    id: 'metab', label: '代谢组 / 代谢物',
    core: ['代谢组'],
    aliases: ['代谢组', '代谢物', '代谢谱', '代谢组学', 'metabolomics', 'metabolite', '代谢']
  },
  {
    id: 'single', label: '单细胞 / 空间组学',
    core: ['单细胞'],
    aliases: ['单细胞', 'scRNA', '空间转录组', '空间组学', 'single-cell', 'single cell', 'spatial transcriptomic']
  },
  {
    id: 'epi', label: '表观遗传 / 甲基化',
    core: ['表观', '甲基化'],
    aliases: ['表观', '甲基化', '组蛋白', '染色质', '表观遗传', 'DNA甲基化',
              'epigenetic', 'methylation', 'histone', 'chromatin']
  },
  {
    id: 'pan', label: '泛基因组 / 图形基因组',
    core: ['泛基因组'],
    aliases: ['泛基因组', 'pan-genome', 'pangenome', '图形基因组', 'graph genome', '变异图谱']
  },
  {
    id: 'germplasm', label: '种质资源 / 野生稻',
    core: ['种质资源', '野生稻'],
    aliases: ['种质资源', '种质资源学', '野生稻', '地方品种', '农家种', '资源鉴定', '种质创新',
              'germplasm', 'wild rice', 'landrace', 'genetic resource']
  },
  {
    id: 'heterosis', label: '杂种优势 / 籼粳交',
    core: ['杂种优势'],
    aliases: ['杂种优势', 'heterosis', '籼粳', '亚种间', '配合力', '杂交稻']
  },
  {
    id: 'yield', label: '产量 / 株型 / 穗粒',
    core: ['产量', '株型'],
    aliases: ['产量', '株型', '分蘖', '穗型', '穗粒', '粒型', '粒长', '粒重', '千粒重', '结实率',
              '源库', '理想株型', 'yield', 'plant architecture', 'tillering', 'grain size',
              'grain weight', 'panicle']
  },
  {
    id: 'quality', label: '品质 / 稻米食味',
    core: ['品质', '垩白'],
    aliases: ['品质', '稻米品质', '垩白', '食味', '直链淀粉', '胶稠度', '蒸煮', '外观品质',
              'grain quality', 'eating quality', 'amylose', 'chalkiness']
  },
  {
    id: 'disease', label: '抗病 / 稻瘟病',
    core: ['抗病', '稻瘟'],
    aliases: ['抗病', '稻瘟', '白叶枯', '纹枯', '稻曲病', '抗病性', '广谱抗病', 'NLR',
              'disease resistance', 'blast', 'bacterial blight', 'R gene', '免疫']
  },
  {
    id: 'insect', label: '抗虫',
    core: ['抗虫'],
    aliases: ['抗虫', '褐飞虱', '螟虫', '虫害', 'insect resistance', 'planthopper', 'borer']
  },
  {
    id: 'nutrient', label: '养分高效 / 氮磷钾',
    core: ['氮高效', '养分'],
    aliases: ['氮高效', '养分', '氮利用', '氮肥', '磷', '钾', '营养高效', '肥料',
              'nutrient use efficiency', 'nitrogen', 'phosphate', 'NUE']
  },
  {
    id: 'root', label: '根系 / 根构型',
    core: ['根系'],
    aliases: ['根系', '根构型', '侧根', '根毛', 'root system', 'root architecture', 'lateral root']
  },
  {
    id: 'heading', label: '抽穗期 / 光周期',
    core: ['抽穗期', '光周期'],
    aliases: ['抽穗期', '光周期', '开花期', '生育期', '感光', 'heading date', 'photoperiod', 'flowering time']
  },
  {
    id: 'sterile', label: '雄性不育 / 育性',
    core: ['雄性不育', '不育'],
    aliases: ['雄性不育', '细胞质雄性不育', '光温敏', '不育系', '恢复系', '育性', 'CMS',
              'male sterility', 'restorer', 'fertility']
  },
  {
    id: 'polyploid', label: '多倍体 / 四倍体',
    core: ['多倍体', '四倍体'],
    aliases: ['多倍体', '四倍体', '异源四倍体', '整倍体', 'polyploid', 'tetraploid', 'neopolyploid']
  },
  {
    id: 'breeding', label: '分子育种 / 设计育种',
    core: ['分子育种', '设计育种'],
    aliases: ['分子育种', '设计育种', '分子设计', '基因组选择', '标记辅助', 'MAS', 'GS',
              '智慧育种', '精准育种', 'molecular breeding', 'genomic selection', 'marker-assisted',
              'design breeding', '智能育种']
  },
  {
    id: 'genomics', label: '基因组学 / 生物信息',
    core: ['基因组学', '生物信息'],
    aliases: ['基因组学', '比较基因组', '全基因组', '基因组育种', '基因组演化', '生物信息', '演化', '进化', '驯化',
              'genomics', 'bioinformatics', 'comparative genomics', 'evolution', 'domestication']
  },
  {
    id: 'pheno', label: '表型组 / 高通量平台',
    core: ['表型'],
    aliases: ['表型', '表型组', '高通量表型', '遥感', '株型测量', '数字化育种',
              'phenomics', 'phenotyping', 'high-throughput phenotyping']
  },
  {
    id: 'protein', label: '蛋白质组',
    core: ['蛋白质组'],
    aliases: ['蛋白质组', '蛋白组', 'proteomics', 'proteome']
  },
  {
    id: 'ion', label: '重金属 / 矿质营养',
    core: ['镉', '重金属'],
    aliases: ['镉', '重金属', '低镉', '离子组', '矿质', '微量元素', '砷',
              'cadmium', 'heavy metal', 'ionome', 'mineral element']
  },
  {
    id: 'stress', label: '抗逆（泛）',
    core: ['抗逆', '逆境'],
    aliases: ['抗逆', '逆境', '非生物胁迫', '非生物逆境', '胁迫响应', 'abiotic stress', 'stress tolerance']
  },
  {
    id: 'cell', label: '细胞生物学 / 发育',
    core: ['发育'],
    aliases: ['发育', '细胞分裂', '细胞壁', '器官发生', '形态建成', 'development', 'cell biology',
              'meristem', 'organogenesis']
  },
  {
    id: 'hormone', label: '激素信号',
    core: ['激素'],
    aliases: ['激素', '生长素', '赤霉素', '脱落酸', '独脚金内酯', '油菜素内酯', '茉莉酸', '水杨酸',
              'hormone', 'auxin', 'gibberellin', 'ABA', 'strigolactone', 'brassinosteroid', 'jasmonate']
  }
];

/* 泛词/停用词：不参与打分，避免"水稻""研究"等词把所有人拉成同分 */
window.STOPWORDS = ['水稻', '稻', '研究', '方向', '老师', '导师', '博士', '硕士', '研究生',
                    '招生', '课题组', '教授', '研究员', '作物', '植物', '基因', '功能', '分子',
                    '机制', '调控', 'rice', 'Oryza'];
