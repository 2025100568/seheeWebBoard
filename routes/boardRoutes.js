// express 모듈 불러오기
const express = require('express');
// 라우터 생성
const router = express.Router();
// 라우팅 설정
router.route('/write')
.get((req,res) => {
    res.render('write', { userid: req.session.userid });
})
.post(async(req,res) => {
// post data 얻기
    const userid = req.session.userid;
    const {title, content} = req.body; // 모두 입력하도록
    let tags = req.body.tags || '';
    if (Array.isArray(tags)) {
        if (tags.length > 2) {
            return res.status(400).send('해시태그는 최대 2개까지 선택할 수 있습니다.');
        }
        tags = tags.join(',');
    }
    if( !userid || !title || !content ) {
        return res.status(400).send('필수값이 입력되지 않았습니다.');
    }
    // mysql 모듈 불러오기
    const dbConn = require('../db/dbConnect');
    // 글 등록
    try{
        let sql = `insert into board values(NULL, '${userid}', '${title}', '${content}',0,now(),'','${tags}')`;
        let [results] = await dbConn.query(sql);
        console.log('글 등록 성공:', results);
        return res.render('write_res', {error:false, userid: req.session.userid});
    } catch(err) {
        console.error('쿼리 실행 오류:', err);
        return res.status(400).send('쿼리 실행 오류'); // 사용자 페이지에 알림
    }
});
//글 목록
router.route('/list{/:page}') // 선택적 파라메터로 page 받기
.get(async (req,res)=>{
    let page = Number(req.params.page)||0; // 페이지 받기
    let tag = req.query.tag || '';
    let whereSql = '';
    if (tag) {
        whereSql = ` where tags like '%#${tag}%'`;
    }
    // 변수 설정
    let totalCount = 0; // 전체 글의 수
    let pageCount = 5; // 페이지 당 글의 수
    let totalPage = 0; // 전체 페이지 수
    let offset = 0; // 페이지의 시작 글 위치
    // db 연결
    let dbConn = require('../db/dbConnect');
    try{
        // 전체 글의 수 조회
        let sql = 'select count(*) as cnt from board' + whereSql;
        let [results] = await dbConn.query(sql);
        totalCount = results[0].cnt;
        totalPage = Math.ceil(totalCount/pageCount);
        if( page < 0 || totalPage === 0 ) page = 0;
        else if( page >= totalPage ) page = totalPage-1;
        offset = page * pageCount;
    } catch(err) {
        console.error('전체 글수 조회 오류:', err);
        return res.status(400).send('전체 글수 조회 오류');
    }
    // 페이지 글 목록 조회
    try{
        let topSql = `select idx, userid, title, reg_date, hit from board order by hit desc, idx desc limit 3`;
        let [topRows] = await dbConn.query(topSql);
        let sql = `select idx, userid, title, reg_date, hit from board${whereSql} order by idx desc limit ${offset}, ${pageCount}`;
        let [rows] = await dbConn.query(sql);
        req.session.page = page;
        return res.render('list', {
            rows: rows,
            topRows: topRows,
            page: page,
            totalPage: totalPage,
            userid: req.session.userid,
            tag: tag
        });
    } catch(err) {
        console.error(`${page} 페이지 글 목록 조회 오류:`, err);
        return res.status(400).send('게시판 목록 조회 오류');
    }
});
// 글 보기
router.route('/view/:idx')
.get(async (req, res)=>{
    let idx = req.params.idx;
    let page = req.session.page || 0;
    // db 연결
    let dbConn = require('../db/dbConnect');
    
    function n12br(str){
        if( typeof str !== 'string' ) return str;
        return str.replace(/\n/g, '<br>');
    }

    try{
        let sql = `select * from board where idx = ${idx}`;
        let [rows] = await dbConn.query(sql);
        if(rows.length == 0) return res.status(400).send('글이 존재하지 않습니다.');
        if (rows[0].userid !== req.session.userid) {
            await dbConn.query(`update board set hit = hit + 1 where idx = ${idx}`);
            rows[0].hit += 1;
        }
        let [comments] = await dbConn.query(`select * from comment where bidx = ${idx} order by cidx asc`);
        // 줄바꿈 처리
        rows[0].content = n12br(rows[0].content);
        return res.render('view', { row: rows[0], comments: comments, page: page, userid: req.session.userid });
    } catch(err) {
        console.error(`${idx} 글번호 조회 오류:`, err);
        return res.status(400).send('글 조회 오류');
    }
});
router.route('/comment/:idx')
.post(async (req, res) => {
    let idx = req.params.idx;
    const userid = req.session.userid;
    const { content } = req.body;
    if (!userid || !content) {
        return res.status(400).send('댓글 내용을 입력하세요.');
    }
    const dbConn = require('../db/dbConnect');
    try {
        let sql = `insert into comment values(NULL, ${idx}, '${userid}', '${content}', now())`;
        await dbConn.query(sql);
        return res.redirect(`/board/view/${idx}`);
    } catch (err) {
        console.error('댓글 등록 오류:', err);
        return res.status(400).send('댓글 등록 오류');
    }
});
router.route('/comment/del/:cidx')
.post(async (req, res) => {
    let cidx = req.params.cidx;
    let bidx = req.body.bidx;
    const dbConn = require('../db/dbConnect');
    try {
        let sql = `delete from comment where cidx = ${cidx} and userid = '${req.session.userid}'`;
        await dbConn.query(sql);
        return res.redirect(`/board/view/${bidx}`);
    } catch (err) {
        console.error('댓글 삭제 오류:', err);
        return res.status(400).send('댓글 삭제 오류');
    }
});
// 글 수정
router.route('/edit/:idx')
.get(async (req, res)=>{
    let idx = req.params.idx;
    // db 연결
    let dbConn = require('../db/dbConnect');
    
    try{
        let sql = `select * from board where idx = ${idx}`;
        let [rows] = await dbConn.query(sql);
        if(rows.length == 0) return res.status(400).send('글이 존재하지 않습니다.');
        if (rows[0].userid !== req.session.userid) {
            return res.status(403).send('작성자만 수정할 수 있습니다.');
        }
        return res.render('edit', { row: rows[0], userid: req.session.userid });
    } catch(err) {
        console.error(`${idx} 글번호 조회 오류:`, err);
        return res.status(400).send('글 조회 오류');
    }
})
.post(async (req, res)=>{
    // 글 번호 파라메터
    let idx = req.params.idx;
    let page = req.session.page || 0;
    // post data 얻기
    const {userid, title, content} = req.body; 
    if( !userid || !title || !content ) {
        return res.status(400).send('필수값이 입력되지 않았습니다.');
    }
    // mysql 모듈 불러오기
    const dbConn = require('../db/dbConnect');
    // 글 수정
    try{
        let [rows] = await dbConn.query(`select userid from board where idx = ${idx}`);
        if(rows.length == 0) return res.status(400).send('글이 존재하지 않습니다.');
        if (rows[0].userid !== req.session.userid) {
            return res.status(403).send('작성자만 수정할 수 있습니다.');
        }
        let sql = `update board set title= '${title}', content='${content}' where idx = ${idx}`;
        let [results] = await dbConn.query(sql);
        return res.render('edit_res', {error:false, page: page, userid: req.session.userid});
    } catch(err) {
        console.error('업데이트 쿼리 실행 오류:', err);
        return res.render('edit_res', {error:true, page: page, userid: req.session.userid});
    }
});
//글 삭제
router.route('/del/:idx')
.get(async (req, res)=>{
    let idx = req.params.idx;
    const dbConn = require('../db/dbConnect');
    try{
        let sql = `select userid from board where idx = ${idx}`;
        let [rows] = await dbConn.query(sql);
        if(rows.length == 0) return res.status(400).send('글이 존재하지 않습니다.');
        if (rows[0].userid !== req.session.userid) {
            return res.status(403).send('작성자만 삭제할 수 있습니다.');
        }
        return res.render('del', { userid: req.session.userid });
    } catch(err) {
        console.error(`${idx} 글번호 조회 오류:`, err);
        return res.status(400).send('글 조회 오류');
    }
})
.post(async (req, res)=>{
    let idx = req.params.idx;
    let page = req.session.page || 0;
    // mysql 모듈 불러오기
    const dbConn = require('../db/dbConnect');
    // 글 삭제
    try{
        let [rows] = await dbConn.query(`select userid from board where idx = ${idx}`);
        if(rows.length == 0) return res.status(400).send('글이 존재하지 않습니다.');
        if (rows[0].userid !== req.session.userid) {
            return res.status(403).send('작성자만 삭제할 수 있습니다.');
        }
        let sql = `delete from board where idx = ${idx}`;
        let [results] = await dbConn.query(sql);
        return res.render('del_res', {error:false, page: page, userid: req.session.userid});
    } catch(err) {
        console.error('업데이트 쿼리 실행 오류:', err);
        return res.render('del_res', {error:true, page: page, userid: req.session.userid});
    }
});

module.exports = router;