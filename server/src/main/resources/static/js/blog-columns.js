const BLOG_COLUMNS = [
  { target: 'article', title: '文章', href: '#/category/article' },
  { target: 'think', title: '思考', href: '#/category/think' },
  { target: 'note', title: '笔记', href: '#/category/note' },
  { target: 'link', title: '链接', href: '#/links' },
];

function blogColumnMenus(menus) {
  return BLOG_COLUMNS.map(column => {
    const menu = menus.find(item => item.kind === 'label' && item.target === column.target);
    return { ...column, id: menu?.id };
  });
}
