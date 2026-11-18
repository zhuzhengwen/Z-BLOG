<template>
  <view class="page">
    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="toprow">
        <view class="navbtn" @click="back"><image class="nav-icon" :src="icon('arrow-left')" mode="aspectFit" /></view>
        <text class="toptitle">{{ title }}</text>
        <view class="navbtn" @click="view = 'settings'"><image v-if="membership && membership.status === 'active'" class="nav-icon" :src="icon('more-horizontal')" mode="aspectFit" /></view>
      </view>
      <view v-if="membership && membership.status === 'active' && mainTabs.indexOf(view) >= 0" class="tabs">
        <view v-for="t in visibleTabs" :key="t.key" class="tab" :class="{ 'tab--on': view === t.key }" @click="switchTab(t.key)">{{ t.label }}<text v-if="t.key === 'approval' && pendingCount" class="tab__badge">{{ pendingCount }}</text></view>
      </view>
    </view>

    <scroll-view class="body" scroll-y @scrolltolower="onReachBottom">
      <view v-if="loading && !membership" class="center">正在载入家庭物品…</view>
      <view v-else-if="serverUnsupported" class="content setup"><text class="headline">服务端尚未更新</text><text class="hint">当前服务器还没有家庭物品接口。更新并重启服务端后，返回此页即可使用。</text></view>
      <view v-else-if="!membership" class="content setup">
        <text class="eyebrow">从这里开始记录家里的东西</text><text class="headline">创建我们的家</text>
        <text class="hint">创建后可以邀请另一位成年人，并为孩子建立物品档案。</text>
        <input v-model="householdName" class="field" maxlength="80" placeholder="家庭名称，如：我们的家" />
        <button class="primary" :loading="saving" @click="createHousehold">创建家庭</button>
      </view>
      <view v-else-if="membership.status === 'invited'" class="content setup">
        <text class="eyebrow">收到家庭邀请</text><text class="headline">{{ membership.householdName }}</text>
        <text class="hint">接受后可以查看家庭物品，和另一位成年人互相审批购入申请。</text>
        <button class="primary" :loading="saving" @click="acceptInvite">接受邀请</button>
      </view>
      <view v-else class="content">
        <template v-if="view === 'home'">
          <text class="eyebrow">{{ membership.householdName }}</text><text class="headline">心里有数，找得到</text>

          <!-- 一件物品都还没有时，整页只讲一件事：先拍一件。
               原来这里照样铺三个 0 的数字卡、归属行和十一条计数为 0 的分类，
               要滑到最底下才看见「还没有物品」—— 一屏的零说明不了任何事。 -->
          <view v-if="!(reports.activeItems || 0) && !items.length" class="first-run">
            <image class="first-run__icon" :src="icon('camera')" mode="aspectFit" />
            <text class="first-run__title">先拍一件东西</text>
            <text class="first-run__hint">拍下实物、填个名字和存放位置，往后想找它就不用翻箱倒柜了。</text>
            <button class="primary full" @click="startAdd()"><image class="button-icon" :src="icon('camera', $tone('onPrimary'))" mode="aspectFit" />拍照入库</button>
            <text v-if="soloHousehold" class="sub">想和另一半一起管？到「家庭设置」里邀请对方。</text>
          </view>

          <template v-else>
            <view class="stats"><view><text>在库物品</text><text class="stats__num">{{ reports.activeItems || 0 }}<text class="stats__unit"> 件</text></text></view><view v-if="!soloHousehold" @click="switchTab('approval')"><text>待审批</text><text class="stats__num">{{ pendingCount }}<text class="stats__unit"> 项</text></text></view><view v-if="!soloHousehold" @click="switchTab('approval')"><text>待入库</text><text class="stats__num">{{ reports.waitingReceipt || 0 }}<text class="stats__unit"> 项</text></text></view><view v-if="soloHousehold"><text>购入成本</text><text class="stats__num">{{ money(totalCost) }}</text></view></view>
            <view class="actions"><button class="primary" @click="startAdd()"><image class="button-icon" :src="icon('camera', $tone('onPrimary'))" mode="aspectFit" />拍照入库</button><button v-if="!soloHousehold" class="secondary" @click="startRequest"><image class="button-icon" :src="icon('cart')" mode="aspectFit" />申请购入</button></view>
            <!-- 只有自己一个人时不展示归属筛选：一行里只有「全家」和自己，点哪个结果都一样 -->
            <template v-if="members.filter(m => m.status === 'active').length > 1">
              <text class="section-title">按归属查看</text>
              <view class="people"><view @click="filterPerson(null)"><text class="person-avatar">家</text><text>全家</text></view><view v-for="m in members" :key="m.id" @click="filterPerson(m.id)"><text class="person-avatar">{{ (m.displayName || '?').slice(0,1) }}</text><text>{{ m.displayName }}</text></view></view>
            </template>
            <view class="section-row"><text class="section-title">物品分类</text><text class="more" @click="switchTab('items')">查看全部 ›</text></view>
            <!-- 只列有东西的类别。空类别在清单页的筛选里仍然选得到，不必在总览上占一行。 -->
            <view class="list"><view v-for="c in stockedCategories" :key="c.id" class="row" @click="filterCategory(c.id)"><view class="row__icon"><image :src="icon(categoryIcon(c.name))" mode="aspectFit" /></view><view class="row__body"><text>{{ c.name }}</text><text class="sub">{{ childCategoryNames(c.id) }}</text></view><text class="sub">{{ categoryCount(c.name) }}</text><image class="chev-icon" :src="icon('chevron-right')" mode="aspectFit" /></view></view>
            <text class="section-title">最近入库</text><view class="list"><view v-for="i in items.slice(0,3)" :key="i.id" class="row" @click="openItem(i.id)"><image v-if="photoPaths[i.photoId]" class="thumb" :src="photoPaths[i.photoId]" mode="aspectFill" /><view v-else class="thumb thumb--empty"><image :src="icon('box')" mode="aspectFit" /></view><view class="row__body"><text>{{ i.name }}</text><text class="sub">{{ i.location || '未填写位置' }}</text></view><image class="chev-icon" :src="icon('chevron-right')" mode="aspectFit" /></view></view>
          </template>
        </template>

        <template v-else-if="view === 'items'">
          <text class="eyebrow">{{ reports.activeItems || 0 }} 件在库</text><text class="headline">{{ showDeleted ? '已删除物品' : '物品清单' }}</text>
          <view class="filters"><view class="filter" :class="{ 'filter--on': !showDeleted }" @click="setDeleted(false)">当前在库</view><view class="filter" :class="{ 'filter--on': showDeleted }" @click="setDeleted(true)">删除记录</view></view>
          <input v-model="keyword" class="field" confirm-type="search" placeholder="搜索物品名称" @confirm="loadItems(false)" />
          <view class="filters"><picker :range="filterCategoryLabels" :value="filterCategoryIndex" @change="onFilterCategory"><view class="filter">{{ filterCategoryLabels[filterCategoryIndex] }} ▾</view></picker><picker :range="filterOwnerLabels" :value="filterOwnerIndex" @change="onFilterOwner"><view class="filter">{{ filterOwnerLabels[filterOwnerIndex] }} ▾</view></picker></view>
          <!-- 这个功能的卖点是「先拍实物」，缩略图却只有 44px，照片等于白拍。
               放大到 80px，并且把「存放位置」提到第二行加重显示 —— 打开清单最常
               问的是「它在哪」，之前这句话排在第三行，和类别、数量一个灰度。 -->
          <view class="list"><view v-for="i in items" :key="i.id" class="row row--item" @click="openItem(i.id)"><image v-if="photoPaths[i.photoId]" class="thumb thumb--lg" :src="photoPaths[i.photoId]" mode="aspectFill" /><view v-else class="thumb thumb--lg thumb--empty"><image :src="icon('box')" mode="aspectFit" /></view><view class="row__body"><text class="row__name">{{ i.name }}</text><text class="row__where">{{ i.location || '未填写位置' }}</text><text class="sub">{{ categoryName(i.categoryId) }} · {{ i.quantity }} {{ i.unit }}<text v-if="i.ownerName"> · {{ i.ownerName }}</text></text></view><image class="chev-icon" :src="icon('chevron-right')" mode="aspectFit" /></view></view>
          <text v-if="!items.length" class="empty">没有符合条件的物品</text><button v-if="hasMore" class="secondary full" @click="loadItems(true)">加载更多</button><button v-if="!showDeleted" class="primary full" @click="startAdd()"><image class="button-icon" :src="icon('camera', $tone('onPrimary'))" mode="aspectFit" />拍照入库</button>
        </template>

        <template v-else-if="view === 'detail' && selectedItem">
          <swiper v-if="selectedItem.photoIds && selectedItem.photoIds.length" class="hero-photos" indicator-dots><swiper-item v-for="id in selectedItem.photoIds" :key="id"><image v-if="photoPaths[id]" class="hero-photo" :src="photoPaths[id]" mode="aspectFill" /><view v-else class="hero-photo hero-photo--loading">正在载入照片…</view></swiper-item></swiper>
          <text class="eyebrow">{{ categoryName(selectedItem.categoryId) }}</text>
          <!-- 徽标原来和标题并排挤在一行，长名字一来就被压成竖排的「在/库」。
               改成标题独占一行、徽标跟在 eyebrow 那一行的右侧，谁也不挤谁。 -->
          <view class="detail-head"><text class="status" :class="{ 'status--gone': selectedItem.status !== 'active' }">{{ selectedItem.status === 'active' ? '在库' : '已删除' }}</text></view>
          <text class="headline">{{ selectedItem.name }}</text>
          <view class="facts"><view><text>归属人</text><text>{{ selectedItem.ownerName || '全家共用' }}</text></view><view><text>数量</text><text>{{ selectedItem.quantity }} {{ selectedItem.unit }}</text></view><view><text>存放位置</text><text>{{ selectedItem.location || '未填写' }}</text></view><view><text>来源</text><text>{{ sourceLabel(selectedItem.source) }}</text></view><view><text>入手金额（合计）</text><text>{{ selectedItem.actualCost == null ? '未填写' : money(selectedItem.actualCost) }}</text></view><view><text>入库时间</text><text>{{ date(selectedItem.createdAt) }}</text></view></view>
          <text v-if="selectedItem.notes" class="notes">{{ selectedItem.notes }}</text><text class="section-title">物品记录</text><view v-for="(event, index) in selectedItem.events" :key="index" class="event">● {{ eventLabel(event.action, event.detail) }} · {{ date(event.createdAt) }}</view>
          <!-- 以前这里只有「删除物品」：名字打错、东西换了地方、数量变了，
               唯一的出路都是删掉重拍重建。编辑才是这些场景该走的路。 -->
          <view v-if="selectedItem.status === 'active'" class="detail-actions">
            <button class="primary" @click="startEdit"><image class="button-icon" :src="icon('edit', $tone('onPrimary'))" mode="aspectFit" />编辑</button>
            <button class="danger" @click="deleteSelected">删除物品</button>
          </view>
        </template>

        <template v-else-if="view === 'add'">
          <text class="eyebrow">{{ form.id ? '改完保存，物品记录里会留一条' : '先拍实物，再建档' }}</text><text class="headline">{{ form.id ? '编辑物品' : (form.purchaseLineId ? '到货拍照入库' : '新增物品') }}</text>
          <view class="photo-card"><view class="section-row"><text>实物照片 <text class="required">*</text></text><text class="sub">至少 1 张</text></view><view class="photo-grid"><view class="photo-add" @click="choosePhoto"><image :src="icon('camera')" mode="aspectFit" /><text>{{ form.id ? '再加一张' : '拍摄照片' }}</text></view><view v-for="(pid, index) in form.photoIds" :key="pid" class="photo-slot"><image class="photo-preview" :src="form.localPhotos[index] || photoPaths[pid] || ''" mode="aspectFill" /><text class="photo-drop" @click.stop="dropPhoto(index)">×</text></view></view><text class="sub">可拍摄或从相册选择，最多 8 张</text></view>
          <!-- 关联了购入申请的物品，名称/类别/归属/数量是和申请单核对过的，改了账就散了（后端同样锁死） -->
          <text v-if="form.id && form.purchaseLineId" class="sub">这件是审批购入的，名称、类别、归属和数量跟着申请单走，不能改。</text>
          <text class="label">物品名称 <text class="required">*</text></text><input v-model="form.name" class="field" maxlength="160" placeholder="给物品起个名字" :disabled="!!form.purchaseLineId" />
          <view class="two"><view><text class="label">类别 <text class="required">*</text></text><picker :range="categoryLabels" :value="categoryIndex(form.categoryId)" :disabled="!!form.purchaseLineId" @change="onItemCategory"><view class="field field--picker">{{ categoryName(form.categoryId) }} ▾</view></picker></view><view><text class="label">归属人</text><picker :range="ownerLabels" :value="ownerIndex(form.ownerMemberId)" :disabled="!!form.purchaseLineId" @change="onItemOwner"><view class="field field--picker">{{ ownerName(form.ownerMemberId) }} ▾</view></picker></view></view>
          <view class="two"><view><text class="label">数量 <text class="required">*</text></text><input v-model="form.quantity" class="field" type="number" /></view><view><text class="label">存放位置</text><input v-model="form.location" class="field" maxlength="120" placeholder="如：儿童房衣柜" /></view></view>
          <!-- 来源决定这件东西算不算购入成本，改了报表就对不上账，所以编辑时只读 -->
          <text class="label">来源</text><view class="source-row"><template v-if="form.id"><view class="chosen">{{ sourceLabel(form.source) }}</view></template><template v-else><view :class="{ chosen: form.source === 'existing' }" @click="setSource('existing')">原有物品</view><view :class="{ chosen: form.source === 'gift' }" @click="setSource('gift')">赠与</view><view v-if="form.purchaseLineId" class="chosen">审批购入</view></template></view>
          <text class="label">{{ form.source === 'purchase' ? '实际支付金额（合计）' : '入手金额（合计，可选）' }}</text><input v-model="form.actualCost" class="field" type="digit" placeholder="如：89.00；免费获得可填 0" />
          <text class="label">备注</text><input v-model="form.notes" class="field" maxlength="1000" placeholder="尺码、型号或其他说明" />
          <button class="primary full" :loading="saving" @click="saveItem">{{ form.id ? '保存修改' : '确认入库' }}</button>
          <button v-if="form.id" class="secondary full" @click="view = 'detail'">取消</button>
        </template>

        <template v-else-if="view === 'approval'">
          <text class="eyebrow">先商量，再买入</text><text class="headline">购入审批</text>
          <!-- 互审要两个成年人：一个人的家庭连申请都发不出（后端 createPurchase 直接挡）。
               与其让人填完一整张表再弹错，不如在这里说清楚，并把入口指向邀请。 -->
          <view v-if="soloHousehold" class="setup">
            <text class="hint">购入审批是两个人的事：一个人提，另一个人批。现在家里只有你一位成年人，所以还用不上。</text>
            <button class="secondary full" @click="view = 'settings'">去邀请另一位成年人</button>
          </view>
          <template v-else>
          <view class="filters"><view v-for="t in approvalTabs" :key="t.key" class="filter" :class="{ 'filter--on': approvalTab === t.key }" @click="approvalTab = t.key">{{ t.label }}</view></view>
          <button class="secondary full" @click="startRequest"><image class="button-icon" :src="icon('plus')" mode="aspectFit" />发起购入申请</button>
          <view v-for="r in visiblePurchases" :key="r.id" class="purchase-card"><view class="purchase-head"><view><text>{{ r.requesterName || '家庭成员' }}的申请</text><text class="sub">{{ date(r.createdAt) }}</text></view><text class="purchase-status">{{ purchaseStatus(r.status) }}</text></view><view v-for="l in r.lines" :key="l.id" class="purchase-line"><view class="row__body"><text>{{ l.name }}</text><text class="sub">{{ l.ownerName || '全家共用' }} · {{ l.quantity }} 件{{ l.receivedQuantity ? ' · 已入库 ' + l.receivedQuantity : '' }}</text></view><text>{{ money(l.estimatedCost) }}</text></view><text v-if="r.reason" class="reason">{{ r.reason }}</text><view v-if="r.status === 'pending' && !isMine(r)" class="card-actions"><button class="secondary" @click="decide(r, false)">拒绝</button><button class="primary" @click="decide(r, true)">同意购入</button></view><view v-if="r.status === 'approved' || r.status === 'partial'"><button v-for="l in receivableLines(r)" :key="l.id" class="secondary full" @click="startReceipt(l)">{{ l.name }} · 到货拍照入库 →</button></view></view>
          <text v-if="!visiblePurchases.length" class="empty">这里暂时没有申请</text>
          </template>
        </template>

        <template v-else-if="view === 'request'">
          <text class="eyebrow">由另一位成年人审批</text><text class="headline">申请购入</text>
          <view v-for="(line, index) in purchaseForm.lines" :key="index" class="request-form"><view class="section-row"><text>物品 {{ index + 1 }}</text><text v-if="purchaseForm.lines.length > 1" class="more" @click="purchaseForm.lines.splice(index, 1)">移除</text></view><input v-model="line.name" class="field" maxlength="160" placeholder="想买什么" /><view class="two"><picker :range="categoryLabels" :value="categoryIndex(line.categoryId)" @change="onLineCategory($event, index)"><view class="field field--picker">{{ categoryName(line.categoryId) }} ▾</view></picker><picker :range="ownerLabels" :value="ownerIndex(line.ownerMemberId)" @change="onLineOwner($event, index)"><view class="field field--picker">{{ ownerName(line.ownerMemberId) }} ▾</view></picker></view><view class="two"><input v-model="line.quantity" class="field" type="number" placeholder="数量" /><input v-model="line.estimatedCost" class="field" type="digit" placeholder="预计总价 ¥" /></view><input v-model="line.productUrl" class="field" placeholder="商品链接（选填）" /></view>
          <button class="secondary full" @click="addPurchaseLine"><image class="button-icon" :src="icon('plus')" mode="aspectFit" />添加一件物品</button><text class="label">购买理由</text><input v-model="purchaseForm.reason" class="field" maxlength="500" placeholder="说明为什么需要购入" /><text class="sub">审批通过后，到货仍需拍照并确认入库。</text><button class="primary full" :loading="saving" @click="submitPurchase">提交审批</button>
        </template>

        <template v-else-if="view === 'reports'">
          <text class="eyebrow">当前在库</text><text class="headline">分类报表</text>
          <!-- 原来 0 件物品时，四个标题下面空空如也地挂着，像页面没加载完。
               没有数据就只说一句话，别把空骨架摆出来。 -->
          <view v-if="!(reports.activeItems || 0)" class="first-run">
            <image class="first-run__icon" :src="icon('chart')" mode="aspectFit" />
            <text class="first-run__title">还没有可统计的物品</text>
            <text class="first-run__hint">录入几件之后，这里会按类别、归属、存放位置和月度支出分别算给你看。</text>
            <button class="primary full" @click="startAdd()"><image class="button-icon" :src="icon('camera', $tone('onPrimary'))" mode="aspectFit" />拍照入库</button>
          </view>
          <template v-else>
            <view class="report-stats"><view><text>在库物品</text><text class="report-value">{{ reports.activeItems || 0 }} 件</text></view><view><text>购入成本</text><text class="report-value">{{ money(totalCost) }}</text></view></view>
            <text class="section-title">按类别 · 件数</text><view v-for="(r, index) in reports.byCategory || []" :key="index" class="barrow"><text>{{ r.name }}</text><view class="bartrack"><view :style="{ width: barWidth(r.quantity, reports.byCategory) }"></view></view><text>{{ r.quantity }}</text></view><text v-if="!(reports.byCategory || []).length" class="empty">暂无数据</text>
            <template v-if="(reports.byMember || []).length"><text class="section-title">按归属</text><view class="report-members"><view v-for="(r, index) in reports.byMember" :key="index"><text>{{ r.name }}</text><text class="report-value">{{ r.quantity }}</text></view></view></template>
            <text class="section-title">按存放位置</text><view v-for="(r, index) in reports.byLocation || []" :key="index" class="report-row"><text>{{ r.name }}</text><text>{{ r.quantity }} 件</text></view><text v-if="!(reports.byLocation || []).length" class="empty">还没有人填过存放位置</text>
            <text class="section-title">月度购入成本</text><view v-for="(r, index) in reports.monthlyCost || []" :key="index" class="report-row"><text>{{ r.year }} 年 {{ r.month }} 月</text><text>{{ money(r.cost) }}</text></view><text v-if="!(reports.monthlyCost || []).length" class="empty">还没有记过金额</text>
            <text class="sub report-note">实际购入支出不会因物品损坏或丢弃而消失；误录会从统计中排除。</text>
          </template>
        </template>

        <template v-else-if="view === 'settings'">
          <text class="eyebrow">{{ membership.householdName }}</text><text class="headline">家庭设置</text><text class="section-title">家庭成员</text><view class="list"><view v-for="m in members" :key="m.id" class="row"><text class="person-avatar">{{ m.displayName.slice(0,1) }}</text><view class="row__body"><text>{{ m.displayName }}</text><text class="sub">{{ m.role === 'child' ? '孩子档案' : '成年人' }}</text></view><text class="sub">{{ m.status === 'invited' ? '待接受' : '已加入' }}</text></view></view>
          <text class="section-title">邀请另一位成年人</text><input v-model="inviteLogin" class="field" placeholder="填写对方在本站的登录名" /><button class="secondary full" :loading="saving" @click="invite">发送邀请</button>
          <text class="section-title">添加孩子档案</text><input v-model="childName" class="field" placeholder="孩子的称呼" /><button class="secondary full" :loading="saving" @click="addChild">添加孩子</button>
        </template>
      </view>
    </scroll-view>
  </view>
</template>

<script>
import family, { uploadFamilyPhoto, familyPhotoPath } from '../../utils/family.js'
import { iconUri } from '../../utils/icons.js'

const mainTabs = ['home', 'items', 'approval', 'reports']
const entryViews = [...mainTabs, 'add', 'settings']
const tabs = [{ key: 'home', label: '总览' }, { key: 'items', label: '物品' }, { key: 'approval', label: '审批' }, { key: 'reports', label: '报表' }]
const newLine = () => ({ name: '', categoryId: null, ownerMemberId: null, quantity: '1', estimatedCost: '', productUrl: '' })
// id 为 null 表示新建；编辑时填上物品 id，同一张表单两用（见 startEdit）
const newItem = () => ({ id: null, name: '', categoryId: null, ownerMemberId: null, location: '', quantity: '1', unit: '件', source: 'existing', purchaseLineId: null, actualCost: '', notes: '', photoIds: [], localPhotos: [] })

export default {
  data() {
    return { statusBarHeight: 20, loading: true, saving: false, view: 'home', entryView: 'home', mainTabs, tabs,
      membership: null, members: [], categories: [], reports: {}, items: [], purchases: [], photoPaths: {}, serverUnsupported: false, adultCount: 1,
      selectedItem: null, householdName: '我们的家', inviteLogin: '', childName: '', keyword: '',
      filterCategoryId: null, filterOwnerId: null, showDeleted: false, page: 1, hasMore: false, approvalTab: 'pending',
      approvalTabs: [{ key: 'pending', label: '待我审批' }, { key: 'receiving', label: '待入库' }, { key: 'all', label: '全部' }],
      form: newItem(), purchaseForm: { reason: '', lines: [newLine()] },
    }
  },
  computed: {
    title() { if (this.view === 'add') return this.form.id ? '编辑物品' : '拍照入库'; return ({ home: '家庭物品', items: '物品清单', detail: '物品详情', approval: '购入审批', request: '申请购入', reports: '报表', settings: '家庭设置' })[this.view] || '家庭物品' },
    topCategories() { return this.categories.filter(c => !c.parentId) },
    /** 只有自己一位成年人：互审用不上，相关入口全部收起（后端也会拒绝发起申请）。 */
    soloHousehold() { return (this.adultCount || 1) < 2 },
    visibleTabs() { return this.soloHousehold ? this.tabs.filter(t => t.key !== 'approval') : this.tabs },
    /** 总览只列有东西的类别；空类别在清单页的筛选里照样选得到。 */
    stockedCategories() { return this.topCategories.filter(c => this.categoryCount(c.name) > 0) },
    categoryOptions() { return this.categories },
    categoryLabels() { return this.categories.map(c => this.categoryName(c.id)) },
    ownerOptions() { return [{ id: null, displayName: '全家共用' }, ...this.members.filter(m => m.status === 'active')] },
    ownerLabels() { return this.ownerOptions.map(m => m.displayName) },
    filterCategoryOptions() { return [{ id: null, name: '全部类别' }, ...this.topCategories] },
    filterCategoryLabels() { return this.filterCategoryOptions.map(c => c.name) },
    filterCategoryIndex() { return Math.max(0, this.filterCategoryOptions.findIndex(c => c.id === this.filterCategoryId)) },
    filterOwnerOptions() { return [{ id: null, name: '全部成员' }, ...this.members.filter(m => m.status === 'active').map(m => ({ id: m.id, name: m.displayName }))] },
    filterOwnerLabels() { return this.filterOwnerOptions.map(m => m.name) },
    filterOwnerIndex() { return Math.max(0, this.filterOwnerOptions.findIndex(m => m.id === this.filterOwnerId)) },
    currentUserId() { const me = this.membership && this.members.find(m => m.id === this.membership.id); return me && me.userId },
    pendingCount() { return this.purchases.filter(r => r.status === 'pending' && !this.isMine(r)).length },
    visiblePurchases() { if (this.approvalTab === 'pending') return this.purchases.filter(r => r.status === 'pending' && !this.isMine(r)); if (this.approvalTab === 'receiving') return this.purchases.filter(r => r.status === 'approved' || r.status === 'partial'); return this.purchases },
    totalCost() { return (this.reports.monthlyCost || []).reduce((n, r) => n + Number(r.cost || 0), 0) },
  },
  onLoad(query) {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    if (query && entryViews.includes(query.view)) this.entryView = this.view = query.view
    this.refresh()
  },
  onShow() { if (this.serverUnsupported || (this.membership && this.membership.status === 'active')) this.refresh(false) },
  methods: {
    async refresh(showLoading = true) {
      if (showLoading) this.loading = true
      try {
        const data = await family.overview()
        this.serverUnsupported = false
        this.membership = data.membership || null
        this.members = data.members || []
        this.categories = data.categories || []
        this.reports = data.reports || {}
        // 老服务端没有这个字段：按 1 算会把审批藏掉，按成员数兜底更接近真相
        this.adultCount = data.adultCount != null ? Number(data.adultCount)
          : (data.members || []).filter(m => m.role === 'adult' && m.status === 'active').length || 1
        if (this.view === 'approval' && this.soloHousehold) this.view = 'home'
        if (this.membership && this.membership.status === 'active') {
          if (this.view === 'add' && !this.form.categoryId) {
            const first = this.categories.find(c => c.parentId) || this.categories[0]
            this.form.categoryId = first ? first.id : null
          }
          await Promise.all([this.loadItems(false), this.loadPurchases()])
        }
      } catch (e) { if (e.code === 'FAMILY_UNAVAILABLE') this.serverUnsupported = true; else this.toast(e.message) }
      finally { this.loading = false }
    },
    toast(message) { uni.showToast({ title: message, icon: 'none', duration: 2400 }) },
    back() { if (this.view === 'add' && this.form.id) this.view = 'detail'; else if (this.view === 'detail') this.view = 'items'; else if (this.view === 'request') this.view = 'approval'; else if (this.view !== this.entryView && mainTabs.indexOf(this.view) < 0) this.view = 'home'; else uni.navigateBack() },
    switchTab(tab) { this.view = tab; if (tab === 'home') { this.filterCategoryId = null; this.filterOwnerId = null; this.keyword = ''; this.showDeleted = false; this.loadItems(false) } if (tab === 'items') this.loadItems(false); if (tab === 'approval') this.loadPurchases(); if (tab === 'reports') this.loadReports() },
    async createHousehold() { if (!this.householdName.trim()) return this.toast('请填写家庭名称'); this.saving = true; try { await family.createHousehold(this.householdName.trim()); await this.refresh() } catch (e) { if (e.code === 'FAMILY_UNAVAILABLE') this.serverUnsupported = true; else this.toast(e.message) } finally { this.saving = false } },
    async acceptInvite() { this.saving = true; try { await family.accept(); await this.refresh() } catch (e) { this.toast(e.message) } finally { this.saving = false } },
    async invite() { if (!this.inviteLogin.trim()) return this.toast('请填写登录名'); this.saving = true; try { await family.invite(this.inviteLogin.trim()); this.inviteLogin = ''; await this.refresh(false); this.toast('邀请已发送') } catch (e) { this.toast(e.message) } finally { this.saving = false } },
    async addChild() { if (!this.childName.trim()) return this.toast('请填写孩子称呼'); this.saving = true; try { await family.addChild(this.childName.trim()); this.childName = ''; await this.refresh(false); this.toast('孩子档案已添加') } catch (e) { this.toast(e.message) } finally { this.saving = false } },
    categoryName(id) { const c = this.categories.find(x => x.id === id); if (!c) return '请选择类别'; const p = c.parentId && this.categories.find(x => x.id === c.parentId); return p ? p.name + ' / ' + c.name : c.name },
    childrenOf(id) { return this.categories.filter(c => c.parentId === id) },
    childCategoryNames(id) { return this.childrenOf(id).slice(0, 3).map(c => c.name).join('、') },
    receivableLines(request) { return (request.lines || []).filter(line => line.receivedQuantity < line.quantity) },
    onItemCategory(e) { this.form.categoryId = this.categoryOptions[Number(e.detail.value)].id },
    onItemOwner(e) { this.form.ownerMemberId = this.ownerOptions[Number(e.detail.value)].id },
    onLineCategory(e, index) { this.purchaseForm.lines[index].categoryId = this.categoryOptions[Number(e.detail.value)].id },
    onLineOwner(e, index) { this.purchaseForm.lines[index].ownerMemberId = this.ownerOptions[Number(e.detail.value)].id },
    categoryIndex(id) { return Math.max(0, this.categoryOptions.findIndex(c => c.id === id)) },
    ownerIndex(id) { return Math.max(0, this.ownerOptions.findIndex(m => m.id === id)) },
    ownerName(id) { const m = this.ownerOptions.find(x => x.id === id); return m ? m.displayName : '全家共用' },
    icon(name, color) { return iconUri(name, color || this.$ink) },
    categoryIcon(name) { return ({ '服饰鞋包': 'shirt', '数码电子': 'laptop', '家用电器': 'lamp', '家具家居': 'sofa', '厨房用品': 'utensils', '图书文具': 'book', '玩具育儿': 'toy', '运动出行': 'bike', '日用健康': 'bottle', '工具与收藏': 'wrench' })[name] || 'box' },
    categoryCount(name) { const row = (this.reports.byCategory || []).find(r => r.name === name); return row ? row.quantity : 0 },
    filterPerson(id) { this.filterCategoryId = null; this.filterOwnerId = id; this.showDeleted = false; this.switchTab('items') },
    filterCategory(id) { this.filterOwnerId = null; this.filterCategoryId = id; this.showDeleted = false; this.switchTab('items') },
    setDeleted(value) { this.showDeleted = value; this.loadItems(false) },
    onFilterCategory(e) { this.filterCategoryId = this.filterCategoryOptions[Number(e.detail.value)].id; this.loadItems(false) },
    onFilterOwner(e) { this.filterOwnerId = this.filterOwnerOptions[Number(e.detail.value)].id; this.loadItems(false) },
    async loadItems(append) { try { const p = append ? this.page + 1 : 1; const data = await family.items({ page: p, perPage: 30, categoryId: this.filterCategoryId, ownerMemberId: this.filterOwnerId, q: this.keyword.trim(), deleted: this.showDeleted }); this.items = append ? this.items.concat(data.items || []) : (data.items || []); this.page = p; this.hasMore = this.items.length < (data.total || 0); this.hydrate(this.items) } catch (e) { this.toast(e.message) } },
    onReachBottom() { if (this.view === 'items' && this.hasMore) this.loadItems(true) },
    async loadPurchases() { try { this.purchases = await family.purchases() || [] } catch (e) { this.toast(e.message) } },
    async loadReports() { try { this.reports = await family.reports() || {} } catch (e) { this.toast(e.message) } },
    hydrate(items) { (items || []).forEach(i => { if (i.photoId) this.hydrateOne(i.photoId) }) },
    hydrateOne(id) { if (!id || this.photoPaths[id]) return; familyPhotoPath(id).then(path => this.$set(this.photoPaths, id, path)).catch(() => {}) },
    async openItem(id) { try { this.selectedItem = await family.item(id); (this.selectedItem.photoIds || []).forEach(this.hydrateOne); this.view = 'detail' } catch (e) { this.toast(e.message) } },
    startAdd() { this.form = newItem(); const first = this.categories.find(c => c.parentId) || this.categories[0]; this.form.categoryId = first && first.id; this.view = 'add' },
    /**
     * 用当前物品填满同一张表单，复用「新增」那套界面。
     * 照片这里直接拿已经缓存好的本地路径，省掉一次重新下载；
     * 缓存里没有的（刚换了设备）留空，hydrate 拉到之后会自己补上。
     */
    startEdit() {
      const it = this.selectedItem
      if (!it) return
      const photoIds = (it.photoIds || []).slice()
      photoIds.forEach(this.hydrateOne)
      this.form = {
        id: it.id, name: it.name || '', categoryId: it.categoryId, ownerMemberId: it.ownerMemberId,
        location: it.location || '', quantity: String(it.quantity || 1), unit: it.unit || '件',
        source: it.source, purchaseLineId: it.purchaseLineId,
        actualCost: it.actualCost == null ? '' : String(it.actualCost), notes: it.notes || '',
        photoIds, localPhotos: photoIds.map(id => this.photoPaths[id] || ''),
      }
      this.view = 'add'
    },
    /** 编辑时去掉一张照片。至少得留一张，这是后端的硬要求。 */
    dropPhoto(index) {
      if (this.form.photoIds.length <= 1) return this.toast('至少保留一张实物照片')
      this.form.photoIds.splice(index, 1)
      this.form.localPhotos.splice(index, 1)
    },
    startReceipt(line) { this.startAdd(); this.form.name = line.name; this.form.categoryId = line.categoryId; this.form.ownerMemberId = line.ownerMemberId; this.form.quantity = String(line.quantity - line.receivedQuantity); this.form.source = 'purchase'; this.form.purchaseLineId = line.id; this.form.actualCost = '' },
    setSource(source) { if (this.form.purchaseLineId) return; this.form.source = source },
    choosePhoto() { if (this.form.photoIds.length >= 8) return this.toast('最多上传 8 张'); uni.chooseImage({ count: 8 - this.form.photoIds.length, sourceType: ['camera', 'album'], sizeType: ['compressed'], success: async res => { for (const path of res.tempFilePaths || []) { try { const photo = await uploadFamilyPhoto(path); this.form.photoIds.push(photo.id); this.form.localPhotos.push(path) } catch (e) { this.toast(e.message); break } } } }) },
    async saveItem() { const f = this.form; if (!f.photoIds.length) return this.toast('请先拍摄至少一张实物照片'); if (!f.name.trim() || !f.categoryId) return this.toast('请填写名称和类别'); const qty = Number(f.quantity); if (!Number.isInteger(qty) || qty < 1) return this.toast('数量无效'); const amount = f.actualCost.trim(); if (f.source === 'purchase' && amount === '') return this.toast('请填写实际支付金额'); if (amount !== '' && (!/^\d+(\.\d{1,2})?$/.test(amount) || Number(amount) > 9999999999.99)) return this.toast('金额最多保留两位小数'); this.saving = true; const payload = { name: f.name.trim(), categoryId: f.categoryId, ownerMemberId: f.ownerMemberId, location: f.location.trim(), quantity: qty, unit: f.unit, source: f.source, purchaseLineId: f.purchaseLineId, actualCost: amount === '' ? null : Number(amount), notes: f.notes.trim(), photoIds: f.photoIds }; try { if (f.id) { this.selectedItem = await family.updateItem(f.id, payload); (this.selectedItem.photoIds || []).forEach(this.hydrateOne); this.toast('已保存'); this.view = 'detail' } else { await family.createItem(payload); this.toast('已拍照入库'); this.view = 'items' } await Promise.all([this.loadItems(false), this.loadReports(), this.loadPurchases()]) } catch (e) { this.toast(e.message) } finally { this.saving = false } },
    deleteSelected() { const reasons = ['损坏', '丢弃', '遗失', '误录']; const codes = ['damaged', 'discarded', 'lost', 'mistake']; uni.showActionSheet({ itemList: reasons, success: ({ tapIndex }) => { uni.showModal({ title: '删除物品', content: '删除后将退出当前库存，历史记录会保留。原因：' + reasons[tapIndex], confirmColor: this.$tone('danger'), success: async ({ confirm }) => { if (!confirm) return; try { await family.deleteItem(this.selectedItem.id, codes[tapIndex]); this.toast('已从当前库存移除'); this.view = 'items'; await Promise.all([this.loadItems(false), this.loadReports()]) } catch (e) { this.toast(e.message) } } }) } }) },
    startRequest() { this.purchaseForm = { reason: '', lines: [newLine()] }; const first = this.categories.find(c => c.parentId) || this.categories[0]; this.purchaseForm.lines[0].categoryId = first && first.id; this.view = 'request' },
    addPurchaseLine() { if (this.purchaseForm.lines.length >= 20) return this.toast('一次最多申请 20 件'); const line = newLine(); line.categoryId = this.purchaseForm.lines[0].categoryId; this.purchaseForm.lines.push(line) },
    async submitPurchase() { const lines = this.purchaseForm.lines.map(l => ({ name: l.name.trim(), categoryId: l.categoryId, ownerMemberId: l.ownerMemberId, quantity: Number(l.quantity), estimatedCost: l.estimatedCost === '' ? null : Number(l.estimatedCost), productUrl: l.productUrl.trim() })); if (lines.some(l => !l.name || !l.categoryId || !Number.isInteger(l.quantity) || l.quantity < 1)) return this.toast('请填写每件物品的名称、类别和数量'); this.saving = true; try { await family.createPurchase({ reason: this.purchaseForm.reason.trim(), lines }); this.view = 'approval'; this.approvalTab = 'all'; await this.loadPurchases(); this.toast('申请已提交') } catch (e) { this.toast(e.message) } finally { this.saving = false } },
    isMine(r) { return Number(r.requesterId) === Number(this.currentUserId) },
    decide(r, approve) { uni.showModal({ title: approve ? '同意购入' : '拒绝申请', content: approve ? '批准后，物品到货时仍需拍照入库。' : '确定拒绝这项购入申请？', success: async ({ confirm }) => { if (!confirm) return; try { await family.decide(r.id, approve); await Promise.all([this.loadPurchases(), this.loadReports()]); this.toast(approve ? '已批准' : '已拒绝') } catch (e) { this.toast(e.message) } } }) },
    purchaseStatus(s) { return ({ pending: '待审批', approved: '已批准', partial: '部分入库', received: '已入库', rejected: '已拒绝' })[s] || s },
    sourceLabel(s) { return ({ existing: '原有物品', gift: '赠与', purchase: '审批购入' })[s] || s },
    eventLabel(action, detail) { if (action === 'received') return '拍照入库'; if (action === 'deleted') return '删除：' + ({ damaged: '损坏', discarded: '丢弃', lost: '遗失', mistake: '误录' })[detail]; if (action === 'updated') return '修改：' + detail; return action },
    money(value) { return value == null ? '未填写' : '¥' + Number(value).toFixed(2) },
    date(value) { return value ? String(value).slice(0, 10) : '' },
    barWidth(quantity, list) { const max = Math.max(1, ...(list || []).map(x => Number(x.quantity || 0))); return Math.max(2, Math.round(Number(quantity || 0) / max * 100)) + '%' },
  },
}
</script>

<style lang="scss" scoped>
.page{height:100vh;display:flex;flex-direction:column;background:$bg;color:$ink}.topbar{flex:none;background:$surface;border-bottom:1rpx solid $border}.toprow{height:104rpx;display:flex;align-items:center;justify-content:space-between;padding:0 $gutter}.navbtn{width:70rpx;height:70rpx;display:flex;align-items:center;justify-content:center;font-size:46rpx}.toptitle{font-size:$fs-title;font-weight:600}.tabs{display:flex;padding:0 $gutter}.tab{flex:1;text-align:center;padding:24rpx 0;font-size:$fs-sub;color:$text-dim;position:relative}.tab--on{color:$ink;font-weight:600}.tab--on:after{content:'';position:absolute;bottom:0;left:30%;right:30%;height:5rpx;border-radius:5rpx;background:$primary}.tab__badge{display:inline-block;background:$danger;color:#fff;border-radius:50%;font-size:18rpx;line-height:25rpx;min-width:25rpx;height:25rpx;margin-left:4rpx}.body{flex:1;min-height:0}.content{padding:38rpx $gutter 80rpx}.center{text-align:center;padding:120rpx 0;color:$text-dim}.eyebrow{display:block;color:$text-faint;font-size:$fs-caption;margin-bottom:7rpx}.headline{display:block;font-size:$fs-h2;font-weight:600;margin-bottom:32rpx}.hint,.empty{display:block;color:$text-dim;font-size:$fs-sub;line-height:1.6;margin:20rpx 0}.empty{text-align:center;padding:42rpx 0}.section-title{display:block;font-size:$fs-strong;font-weight:600;margin:46rpx 0 20rpx}.section-row{display:flex;justify-content:space-between;align-items:center}.section-row .section-title{margin-bottom:20rpx}.more{color:$text-dim;font-size:$fs-foot}.sub{display:block;color:$text-faint;font-size:$fs-foot;margin-top:5rpx}.required{color:$danger}.stats,.report-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:12rpx}.stats>view,.report-stats>view{background:$surface;border-radius:$radius-lg;padding:22rpx 18rpx}.stats text,.report-stats text{display:block;color:$text-dim;font-size:$fs-foot}.stats__num{font-size:$fs-h1!important;color:$ink!important;font-weight:600;margin-top:8rpx}.stats__num small{font-size:$fs-foot;color:$text-dim;font-weight:400}.actions,.two,.filters{display:flex;gap:14rpx}.actions{margin-top:24rpx}.actions button{flex:1}.primary,.secondary,.danger{border:0;border-radius:$radius-md;min-height:84rpx;display:flex;align-items:center;justify-content:center;font-size:$fs-sub;font-weight:600;margin:0}.primary{background:$primary;color:$on-primary}.secondary{background:$surface;color:$ink;border:1rpx solid $border}.danger{background:transparent;color:$danger;border:1rpx solid $danger}.full{width:100%;margin-top:24rpx}.people{display:flex;gap:11rpx;overflow-x:auto}.people>view{min-width:140rpx;flex:1;border-radius:$radius-lg;background:$surface;padding:16rpx 6rpx;display:flex;flex-direction:column;align-items:center;gap:7rpx;font-size:$fs-foot}.person-avatar{width:58rpx;height:58rpx;flex:none;border-radius:$radius-md;display:flex;align-items:center;justify-content:center;background:$primary-tint;color:$primary;font-size:$fs-foot}.list{border-radius:$radius-lg;background:$surface;overflow:hidden}.row{min-height:94rpx;display:flex;align-items:center;gap:18rpx;padding:16rpx 20rpx;border-bottom:1rpx solid $hairline}.row:last-child{border-bottom:0}.row__body{flex:1;min-width:0;display:flex;flex-direction:column;font-size:$fs-body}.row__emoji{width:66rpx;height:66rpx;display:flex;align-items:center;justify-content:center;border-radius:$radius-md;background:$surface-2;font-size:36rpx}.chev{font-size:40rpx;color:$text-mute}.thumb{width:92rpx;height:92rpx;flex:none;border-radius:$radius-md}.thumb--empty{background:$surface-2;display:flex;align-items:center;justify-content:center;font-size:40rpx}.field{width:100%;min-height:82rpx;background:$surface;border:1rpx solid $border;border-radius:$radius-md;padding:18rpx 20rpx;font-size:$fs-body;color:$ink;box-sizing:border-box}.field--picker{display:flex;align-items:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.filters{margin:18rpx 0 22rpx}.filter{padding:17rpx 20rpx;background:$surface;border-radius:$radius-sm;color:$text-dim;font-size:$fs-foot;white-space:nowrap}.filter--on{background:$primary;color:$on-primary}.two>*{flex:1;min-width:0}.two{margin-top:16rpx}.label{display:block;margin:27rpx 0 12rpx;font-size:$fs-sub}.photo-card,.purchase-card,.request-form{background:$surface;border-radius:$radius-lg;padding:24rpx;margin-bottom:22rpx}.photo-grid{display:flex;gap:12rpx;flex-wrap:wrap;margin:20rpx 0 14rpx}.photo-add,.photo-preview{width:150rpx;height:150rpx;border-radius:$radius-md}.photo-add{border:2rpx dashed $border;background:$surface-2;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:50rpx;color:$text-dim}.photo-add text{font-size:$fs-foot}.source-row{display:flex;gap:12rpx}.source-row>view{padding:17rpx 23rpx;background:$surface;border-radius:$radius-sm;color:$text-dim;font-size:$fs-foot}.source-row .chosen{background:$primary;color:$on-primary}.hero-photos{height:450rpx;margin-bottom:24rpx;border-radius:$radius-lg;overflow:hidden}.hero-photo{width:100%;height:100%}.hero-photo--loading{background:$surface-2;display:flex;align-items:center;justify-content:center;color:$text-faint}.detail-head{display:flex;align-items:center;justify-content:space-between}.detail-head .headline{margin-bottom:20rpx}.status,.purchase-status{padding:8rpx 14rpx;background:$primary-tint;color:$primary;border-radius:$radius-sm;font-size:$fs-foot}.facts{display:grid;grid-template-columns:1fr 1fr;gap:2rpx;border-radius:$radius-lg;overflow:hidden;background:$border}.facts>view{background:$surface;padding:22rpx}.facts text{display:block;font-size:$fs-sub}.facts text:first-child{font-size:$fs-foot;color:$text-faint;margin-bottom:9rpx}.notes{display:block;color:$text-dim;margin-top:20rpx}.event{padding:14rpx 0;color:$text-dim;font-size:$fs-foot}.purchase-head,.purchase-line,.card-actions,.report-row{display:flex;align-items:center;justify-content:space-between;gap:14rpx}.purchase-head>view{flex:1}.purchase-head text:first-child,.purchase-line text:first-child{display:block;font-size:$fs-body}.purchase-line{padding:25rpx 0;border-bottom:1rpx solid $hairline}.purchase-line>text{font-size:$fs-sub}.reason{display:block;background:$surface-2;padding:18rpx;border-radius:$radius-sm;color:$text-dim;font-size:$fs-foot;margin-top:18rpx}.card-actions{justify-content:flex-end;margin-top:22rpx}.card-actions button{min-width:150rpx}.request-form .field{margin-top:14rpx}.request-form .section-row{font-size:$fs-body}.report-stats{grid-template-columns:1fr 1fr}.report-stats strong{display:block;margin-top:10rpx;font-size:$fs-title}.barrow{display:flex;align-items:center;gap:14rpx;margin:19rpx 0;font-size:$fs-foot}.barrow>text:first-child{width:130rpx}.barrow>text:last-child{width:50rpx;text-align:right}.bartrack{flex:1;height:16rpx;border-radius:12rpx;background:$surface-2;overflow:hidden}.bartrack view{height:100%;border-radius:12rpx;background:$primary}.report-members{display:flex;gap:10rpx}.report-members view{flex:1;background:$surface;border-radius:$radius-md;padding:18rpx 4rpx;text-align:center;font-size:$fs-foot}.report-members strong{display:block;margin-top:7rpx;font-size:$fs-strong}.report-row{background:$surface;padding:20rpx 24rpx;border-bottom:1rpx solid $hairline;font-size:$fs-sub}.report-note{margin-top:24rpx;line-height:1.5}.setup{padding-top:90rpx}.setup .field{margin:36rpx 0 20rpx}
.stats__num .stats__unit{display:inline;color:$text-dim;font-size:$fs-foot;font-weight:400}
.report-stats .report-value,.report-members .report-value{display:block;margin-top:10rpx;font-size:$fs-title;font-weight:600;color:$ink}
.report-members .report-value{margin-top:7rpx;font-size:$fs-strong}
.nav-icon{width:38rpx;height:38rpx}
.button-icon{width:34rpx;height:34rpx;margin-right:10rpx;flex:none}
.row__icon{width:66rpx;height:66rpx;flex:none;border-radius:$radius-md;background:$surface-2;display:flex;align-items:center;justify-content:center}
.row__icon image{width:36rpx;height:36rpx}
.chev-icon{width:27rpx;height:27rpx;flex:none}
.thumb--empty image{width:38rpx;height:38rpx}
.photo-add image{width:48rpx;height:48rpx}

/* 清单行：照片是这个功能的主角，缩略图放大到 160rpx（约 80px），
   名字一行、存放位置一行加重，其余挤到第三行当附注。 */
.row--item{align-items:flex-start;padding:20rpx}
.thumb--lg{width:160rpx;height:160rpx}
.row__name{font-size:$fs-body;font-weight:600;line-height:1.35}
.row__where{display:block;margin-top:8rpx;font-size:$fs-sub;color:$text-dim}
.row--item .chev-icon{margin-top:12rpx}

/* 详情页的状态徽标单独占一行，不再和长标题抢宽度（原来会被压成竖排两个字） */
.detail-head{justify-content:flex-start;margin-bottom:10rpx}
.status--gone{background:$surface-2;color:$text-dim}
.detail-actions{display:flex;gap:14rpx;margin-top:32rpx}
.detail-actions button{flex:1}

/* 编辑时每张照片右上角一个移除角标 */
.photo-slot{position:relative;width:150rpx;height:150rpx}
.photo-slot .photo-preview{width:100%;height:100%}
.photo-drop{position:absolute;top:-10rpx;right:-10rpx;width:44rpx;height:44rpx;line-height:40rpx;text-align:center;border-radius:50%;background:rgba(0,0,0,.6);color:#fff;font-size:30rpx}

/* 空库 / 无数据时的引导块：只说一件事，别摆一屏的 0 */
.first-run{background:$surface;border-radius:$radius-lg;padding:56rpx 34rpx;text-align:center;margin-top:10rpx}
.first-run__icon{width:76rpx;height:76rpx;opacity:.55}
.first-run__title{display:block;margin-top:22rpx;font-size:$fs-strong;font-weight:600}
.first-run__hint{display:block;margin-top:12rpx;color:$text-dim;font-size:$fs-foot;line-height:1.6}
.first-run .full{margin-top:30rpx}
.first-run .sub{margin-top:18rpx}
</style>
