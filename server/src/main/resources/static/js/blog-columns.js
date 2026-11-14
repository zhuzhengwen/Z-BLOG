const BLOG_COLUMNS = [
  { target: 'article', title: '文章', href: '#/' },
  { target: 'think', title: '动态', href: '#/moments' },
  { target: 'link', title: '链接', href: '#/links' },
];

function blogColumnMenus(menus) {
  return BLOG_COLUMNS.map(column => {
    const menu = menus.find(item => item.kind === 'label' && item.target === column.target);
    return { ...column, id: menu?.id };
  });
}
