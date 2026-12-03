import type { Language, NavPageId } from './types.ts';

export const NAV_ITEMS: Array<{
  id: NavPageId;
  group: 'intelligence' | 'data' | 'modeling' | 'outputs';
  label_en: string;
  label_ar: string;
}> = [
  { id: 'overview', group: 'intelligence', label_en: 'Executive Overview', label_ar: 'النظرة التنفيذية' },
  { id: 'explorer', group: 'intelligence', label_en: 'Coastal GIS Explorer', label_ar: 'مستكشف الخرائط الساحلية' },
  { id: 'gee-platform', group: 'data', label_en: 'GEE Live Platform', label_ar: 'منصة GEE المباشرة' },
  { id: 'earth-observation', group: 'data', label_en: 'Remote Sensing, Emissions & GEE', label_ar: 'الاستشعار والانبعاثات و GEE' },
  { id: 'study-areas', group: 'data', label_en: 'Study Area Management', label_ar: 'إدارة مناطق الدراسة' },
  { id: 'data-catalog', group: 'data', label_en: 'Spatial Data Catalog', label_ar: 'فهرس البيانات المكانية' },
  { id: 'criteria', group: 'modeling', label_en: 'Criteria Management', label_ar: 'إدارة المعايير المكانية' },
  { id: 'analysis', group: 'modeling', label_en: 'Suitability Analysis', label_ar: 'تحليل الملاءمة المكانية' },
  { id: 'constraints', group: 'modeling', label_en: 'Constraint Mapping', label_ar: 'خرائط القيود والاستبعاد' },
  { id: 'scenarios', group: 'modeling', label_en: 'Scenario Builder', label_ar: 'منشئ السيناريوهات' },
  { id: 'sensitivity', group: 'modeling', label_en: 'Sensitivity Analysis', label_ar: 'تحليل الحساسية' },
  { id: 'comparison', group: 'outputs', label_en: 'Candidate Site Comparison', label_ar: 'مقارنة المواقع المرشحة' },
  { id: 'results', group: 'outputs', label_en: 'Results & Suitability Maps', label_ar: 'النتائج وخرائط الملاءمة' },
  { id: 'reports', group: 'outputs', label_en: 'Automated Reports', label_ar: 'التقارير الآلية' },
  { id: 'data-sources', group: 'outputs', label_en: 'Data Sources & Metadata', label_ar: 'مصادر البيانات والميتاداتا' },
  { id: 'settings', group: 'outputs', label_en: 'Project Settings', label_ar: 'إعدادات المشروع' },
];

export const NAV_GROUPS: Record<
  'intelligence' | 'data' | 'modeling' | 'outputs',
  { en: string; ar: string }
> = {
  intelligence: { en: 'Workspace', ar: 'مساحة العمل' },
  data: { en: 'Spatial Data', ar: 'البيانات المكانية' },
  modeling: { en: 'MCDA Modeling', ar: 'النمذجة والتحليل' },
  outputs: { en: 'Decisions & Exports', ar: 'القرارات والتصدير' },
};

const DICT: Record<string, { en: string; ar: string }> = {
  app_title: { en: 'Scope', ar: 'Scope' },
  app_subtitle: {
    en: 'Sustainable planning through analysis of coastal environments',
    ar: 'التخطيط المستدام من خلال تحليل البيئات الساحلية',
  },
  mode_demo: {
    en: 'Demonstration Mode',
    ar: 'وضع العرض التوضيحي',
  },
  mode_research: {
    en: 'Research Mode',
    ar: 'الوضع البحثي',
  },
  mode_demo_notice: {
    en: 'Illustrative coastal demonstration datasets active — switch to Research Mode to analyze exclusively uploaded verified datasets.',
    ar: 'البيانات الساحلية التوضيحية نشطة — قم بالتبديل إلى الوضع البحثي لتحليل البيانات المرفوعة والموثقة فقط.',
  },
  mode_research_notice: {
    en: 'Research Mode active — strictly uses uploaded and validated spatial datasets. Missing measurements remain null.',
    ar: 'الوضع البحثي نشط — يعتمد حصرياً على البيانات المكانية المرفوعة والموثقة. القيم المفقودة تبقى غير متوفرة ولا يتم اختلاقها.',
  },
  red_sea: { en: 'Red Sea Coast', ar: 'ساحل البحر الأحمر' },
  mediterranean: { en: 'Mediterranean Coast', ar: 'ساحل البحر المتوسط' },
  all_regions: { en: 'All Egyptian Coasts', ar: 'جميع السواحل المصرية' },
  highly_suitable: { en: 'Highly Suitable', ar: 'ملائم جداً' },
  moderately_suitable: { en: 'Moderately Suitable', ar: 'ملائم بدرجة متوسطة' },
  low_suitability: { en: 'Low Suitability', ar: 'ملاءمة منخفضة' },
  excluded: { en: 'Excluded Areas', ar: 'مناطق مستبعدة' },
  run_analysis: { en: 'Run Spatial Analysis', ar: 'تشغيل التحليل المكاني' },
  export_pdf: { en: 'Export PDF Report', ar: 'تصدير تقرير PDF' },
  export_excel: { en: 'Export Excel (.xlsx)', ar: 'تصدير جداول Excel' },
  export_geojson: { en: 'Export GeoJSON', ar: 'تصدير GeoJSON' },
  export_geotiff: { en: 'Export GeoTIFF (.tif)', ar: 'تصدير GeoTIFF' },
  export_geopackage: { en: 'Export GeoPackage', ar: 'تصدير GeoPackage' },
  export_map_png: { en: 'Export Map Image', ar: 'تصدير صورة الخريطة' },
  total_study_area: { en: 'Total Study Area', ar: 'إجمالي منطقة الدراسة' },
  candidate_sites: { en: 'Candidate Sites', ar: 'المواقع المرشحة' },
  spatial_datasets: { en: 'Spatial Datasets', ar: 'مجموعات البيانات المكانية' },
  top_ranked_site: { en: 'Highest-Ranking Site', ar: 'الموقع الأعلى تصنيفاً' },
  analysis_status: { en: 'Analysis Status', ar: 'حالة التحليل' },
  completed: { en: 'Completed', ar: 'مكتمل' },
  km2: { en: 'km²', ar: 'كم²' },
  km: { en: 'km', ar: 'كم' },
  meters: { en: 'm', ar: 'م' },
  score: { en: 'Score', ar: 'الدرجة' },
  rank: { en: 'Rank', ar: 'الترتيب' },
  weight: { en: 'Weight', ar: 'الوزن النسبي' },
  direction_benefit: { en: 'Benefit (Higher Better)', ar: 'منفعة (الأعلى أفضل)' },
  direction_cost: { en: 'Cost (Lower Better)', ar: 'تكلفة (الأقل أفضل)' },
  save: { en: 'Save', ar: 'حفظ' },
  cancel: { en: 'Cancel', ar: 'إلغاء' },
  delete: { en: 'Delete', ar: 'حذف' },
  edit: { en: 'Edit', ar: 'تعديل' },
  add: { en: 'Add', ar: 'إضافة' },
  search: { en: 'Search', ar: 'بحث' },
  no_data: { en: 'Not Available (Missing)', ar: 'غير متوفر (بيانات مفقودة)' },
  sign_in: { en: 'Analyst Sign In', ar: 'تسجيل دخول الباحث' },
  sign_out: { en: 'Sign Out', ar: 'تسجيل الخروج' },
  disclaimer_title: {
    en: 'Scientific & Legal Screening Disclaimer',
    ar: 'إخلاء مسؤولية علمي وقانوني',
  },
  disclaimer_text: {
    en: 'Preliminary spatial screening output produced by Scope (Sustainable planning through analysis of coastal environments). Results do not substitute formal engineering geotechnical studies, Environmental Impact Assessments (EEAA), statutory coastal setback demarcations, cadastral land-ownership verification, or ground-truth field surveys.',
    ar: 'هذه النتائج تمثل تقييماً مكانياً أولياً لأغراض الفحص والتخطيط عبر مشروع Scope (التخطيط المستدام من خلال تحليل البيئات الساحلية)، ولا تغني عن الدراسات الهندسية والجيوتقنية الرسمية، أو تقييمات الأثر البيئي (جهاز شؤون البيئة)، أو التحديد الرسمي لحرم الشاطئ، أو التحقق المساحي القانوني لملكية الأراضي والمسوحات الميدانية.',
  },
};

export function t(key: string, lang: Language): string {
  const entry = DICT[key];
  if (!entry) return key;
  return lang === 'ar' ? entry.ar : entry.en;
}
